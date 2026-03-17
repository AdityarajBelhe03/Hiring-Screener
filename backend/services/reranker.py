import asyncio
import os
from typing import Optional

import numpy as np
from sentence_transformers import CrossEncoder

RERANKER_MODEL = os.environ.get(
    "RERANKER_MODEL",
    "cross-encoder/ms-marco-MiniLM-L-6-v2",
)

_reranker: Optional[CrossEncoder] = None
_reranker_lock = asyncio.Lock()


async def get_reranker() -> CrossEncoder:
    global _reranker
    if _reranker is None:
        async with _reranker_lock:
            if _reranker is None:
                loop = asyncio.get_running_loop()
                _reranker = await loop.run_in_executor(
                    None,
                    lambda: CrossEncoder(RERANKER_MODEL, max_length=512),
                )
                print(f"[RERANKER] Loaded {RERANKER_MODEL}")
    return _reranker


def sigmoid(x: float) -> float:
    return 1 / (1 + np.exp(-x))


def normalise_reranker_score(raw_score: float) -> float:
    """
    MS MARCO cross-encoder scores range roughly from -10 to +10.
    Map to 0.0-1.0 via sigmoid.
    """
    return float(sigmoid(raw_score))


RERANKER_SEMAPHORE = asyncio.Semaphore(
    int(os.environ.get("RERANKER_MAX_CONCURRENCY", "5"))
)


async def rerank_chunks_against_criterion(
    jd_criterion: str,
    resume_chunks: list[str],
) -> list[float]:
    """
    Given a JD criterion and resume chunks, returns normalised
    relevance scores per chunk where higher means more relevant.
    """
    if not resume_chunks:
        return []

    async with RERANKER_SEMAPHORE:
        reranker = await get_reranker()
        pairs = [[jd_criterion, chunk] for chunk in resume_chunks]

        loop = asyncio.get_running_loop()
        raw_scores = await loop.run_in_executor(
            None,
            lambda: reranker.predict(pairs),
        )
        return [normalise_reranker_score(float(score)) for score in raw_scores]


async def get_best_rerank_score(
    jd_criterion: str,
    resume_chunks: list[str],
    top_k: int = 5,
) -> float:
    """
    Returns the best normalised reranker score across top_k chunks.
    """
    if not resume_chunks:
        return 0.0

    chunks_to_rerank = resume_chunks[:top_k]
    scores = await rerank_chunks_against_criterion(
        jd_criterion,
        chunks_to_rerank,
    )
    return max(scores) if scores else 0.0
