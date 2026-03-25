"""
PipelineQueue: Controls concurrent candidate pipeline execution.

Enforces two limits simultaneously:
  1. Global: max N pipelines running at once across all tenants
  2. Per-tenant: max M pipelines per tenant (fairness)

Usage:
  result = await pipeline_queue.run_candidate_pipeline(
      initial_state=state_dict,
      tenant_id="tenant-uuid",
  )
"""

from __future__ import annotations

import asyncio
import os
import time
from typing import Any

from graphs.candidate_graph import compiled_candidate_graph


class PipelineQueue:
    def __init__(self) -> None:
        self._global_limit = max(
            1, int(os.environ.get("MAX_CONCURRENT_PIPELINES", "3"))
        )
        self._tenant_limit = max(
            1, int(os.environ.get("MAX_CONCURRENT_PIPELINES_PER_TENANT", "2"))
        )
        self._node_concurrency = max(
            1, int(os.environ.get("CANDIDATE_MAX_CONCURRENCY", "10"))
        )

        self._global_semaphore = asyncio.Semaphore(self._global_limit)
        self._tenant_semaphores: dict[str, asyncio.Semaphore] = {}
        self._tenant_lock = asyncio.Lock()

        # Metrics — helpful for debugging
        self._queued: int = 0
        self._active: int = 0
        self._completed: int = 0
        self._failed: int = 0

    async def _get_tenant_semaphore(self, tenant_id: str) -> asyncio.Semaphore:
        async with self._tenant_lock:
            if tenant_id not in self._tenant_semaphores:
                self._tenant_semaphores[tenant_id] = asyncio.Semaphore(
                    self._tenant_limit
                )
            return self._tenant_semaphores[tenant_id]

    async def run_candidate_pipeline(
        self,
        initial_state: dict[str, Any],
        tenant_id: str,
    ) -> dict[str, Any]:
        """
        Run one candidate pipeline with global + per-tenant concurrency control.

        Blocks if limits are reached. Does NOT raise — queues and waits.
        Raises only if the pipeline itself raises after all retries.
        """
        tenant_semaphore = await self._get_tenant_semaphore(tenant_id)
        candidate_id = initial_state.get("candidate_id", "unknown")

        self._queued += 1
        queue_start = time.time()

        try:
            async with self._global_semaphore:
                async with tenant_semaphore:
                    wait_time = time.time() - queue_start
                    self._queued -= 1
                    self._active += 1

                    print(
                        f"[PIPELINE_QUEUE] Starting candidate_id={candidate_id} "
                        f"tenant={tenant_id} "
                        f"(waited {wait_time:.1f}s, "
                        f"active={self._active}, "
                        f"global_limit={self._global_limit})"
                    )

                    try:
                        result = await compiled_candidate_graph.ainvoke(
                            initial_state,
                            config={
                                "max_concurrency": self._node_concurrency,
                                "recursion_limit": 50,
                            },
                        )
                        self._completed += 1
                        print(
                            f"[PIPELINE_QUEUE] Completed candidate_id={candidate_id} "
                            f"(total_completed={self._completed})"
                        )
                        return result

                    except Exception as exc:
                        self._failed += 1
                        print(
                            f"[PIPELINE_QUEUE] Failed candidate_id={candidate_id}: {exc} "
                            f"(total_failed={self._failed})"
                        )
                        raise

                    finally:
                        self._active -= 1

        except asyncio.CancelledError:
            self._queued = max(0, self._queued - 1)
            raise

    @property
    def stats(self) -> dict[str, int]:
        return {
            "queued": self._queued,
            "active": self._active,
            "completed": self._completed,
            "failed": self._failed,
            "global_limit": self._global_limit,
            "tenant_limit": self._tenant_limit,
        }


# Module-level singleton — one queue for the entire FastAPI process
pipeline_queue = PipelineQueue()
