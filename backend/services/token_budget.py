"""
GroqTokenBudget: Sliding-window TPM tracker for Groq API.

Automatically inserts async waits before LLM calls when the
estimated token consumption approaches the Groq TPM limit.
Eliminates burst-induced 429 rate limit errors.

Usage (in models.py ainvoke_with_limit):
  await groq_token_budget.acquire(estimated_tokens=600)
  result = await chain.ainvoke(payload)
  await groq_token_budget.record(actual_tokens=450)
"""

from __future__ import annotations

import asyncio
import os
import time


class GroqTokenBudget:
    def __init__(self) -> None:
        self.tpm_limit: int = max(
            1000, int(os.environ.get("GROQ_TPM_LIMIT", "8000"))
        )
        # Start throttling at this fraction of the limit
        self.safety_fraction: float = float(
            os.environ.get("GROQ_TPM_SAFETY_FRACTION", "0.75")
        )
        self.window_seconds: float = 60.0

        # List of (timestamp, token_count) tuples in the current window
        self._usage: list[tuple[float, int]] = []
        self._lock = asyncio.Lock()

    def _evict_expired(self) -> None:
        cutoff = time.monotonic() - self.window_seconds
        self._usage = [
            (ts, tok) for ts, tok in self._usage if ts > cutoff
        ]

    def _tokens_in_window(self) -> int:
        self._evict_expired()
        return sum(tok for _, tok in self._usage)

    def _threshold(self) -> int:
        return int(self.tpm_limit * self.safety_fraction)

    async def acquire(self, estimated_tokens: int = 500) -> None:
        """
        Call before each LLM invocation.
        Blocks until there is budget available.
        """
        async with self._lock:
            while True:
                self._evict_expired()
                current = self._tokens_in_window()
                threshold = self._threshold()

                if current + estimated_tokens <= threshold:
                    # Budget available — record and proceed
                    self._usage.append((time.monotonic(), estimated_tokens))
                    return

                # Budget exhausted — calculate minimum wait time
                if self._usage:
                    oldest_ts = self._usage[0][0]
                    wait = max(
                        0.5,
                        (oldest_ts + self.window_seconds) - time.monotonic(),
                    )
                else:
                    wait = 1.0

                print(
                    f"[TOKEN_BUDGET] TPM at {current}/{self.tpm_limit} "
                    f"(threshold {threshold}). "
                    f"Waiting {wait:.1f}s before next LLM call."
                )
                # Release lock while waiting so other coroutines can check
                self._lock.release()
                try:
                    await asyncio.sleep(wait)
                finally:
                    await self._lock.acquire()

    async def record(self, actual_tokens: int) -> None:
        """
        Update the last estimate with actual token count after call completes.
        Call this after a successful LLM response with usage metadata.
        Optional — improves accuracy but not required.
        """
        async with self._lock:
            if self._usage:
                ts, _ = self._usage[-1]
                self._usage[-1] = (ts, actual_tokens)

    @property
    def current_usage(self) -> int:
        return self._tokens_in_window()


# Module-level singleton
groq_token_budget = GroqTokenBudget()
