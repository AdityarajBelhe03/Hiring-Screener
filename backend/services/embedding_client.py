import os
import asyncio

from google import genai
from google.genai import types
from dotenv import load_dotenv

load_dotenv()

_GEMINI_API_KEY = os.environ.get("GEMINI_API_KEY")
if _GEMINI_API_KEY:
    GEMINI_CLIENT = genai.Client(api_key=_GEMINI_API_KEY)
else:
    GEMINI_CLIENT = None
    print("WARNING: GEMINI_API_KEY not set. Gemini embeddings will fail.")

GEMINI_EMBED_SEMAPHORE = asyncio.Semaphore(
    int(os.environ.get("GEMINI_EMBED_MAX_CONCURRENCY", "3"))
)
GEMINI_EMBED_MODEL = os.environ.get("GEMINI_EMBED_MODEL", "gemini-embedding-2-preview")
_WARMUP_LOCK = asyncio.Lock()
_WARMED_UP = False


def _extract_embedding_vector(result) -> list[float] | None:
    embeddings = getattr(result, "embeddings", None)
    if embeddings and len(embeddings) > 0:
        values = getattr(embeddings[0], "values", None)
        if values:
            return list(values)

    if isinstance(result, dict):
        # Backward compatibility if SDK response is dict-like.
        direct = result.get("embedding")
        if isinstance(direct, list):
            return direct
        embedded = result.get("embeddings")
        if isinstance(embedded, list) and embedded:
            values = embedded[0].get("values") if isinstance(embedded[0], dict) else None
            if isinstance(values, list):
                return values
    return None


async def get_embedding(text: str, retries: int = 3) -> list[float] | None:
    if not text or not text.strip():
        return []
    if not GEMINI_CLIENT:
        return None

    async with GEMINI_EMBED_SEMAPHORE:
        for attempt in range(retries):
            try:
                loop = asyncio.get_running_loop()
                result = await loop.run_in_executor(
                    None,
                    lambda: GEMINI_CLIENT.models.embed_content(
                        model=GEMINI_EMBED_MODEL,
                        contents=text,
                        config=types.EmbedContentConfig(
                            task_type="RETRIEVAL_DOCUMENT",
                        ),
                    ),
                )
                return _extract_embedding_vector(result)
            except Exception as e:
                wait = 2 ** attempt
                print(
                    f"Gemini embedding attempt {attempt + 1}/{retries} failed: {e}. "
                    f"Retrying in {wait}s"
                )
                await asyncio.sleep(wait)

        print(f"Gemini embedding failed after {retries} attempts for text: {text[:50]}")
        return None


async def warmup_once() -> bool:
    global _WARMED_UP

    if _WARMED_UP:
        return True

    async with _WARMUP_LOCK:
        if _WARMED_UP:
            return True
        vector = await get_embedding("warmup")
        _WARMED_UP = bool(vector)
        if _WARMED_UP:
            print("[EMBEDDING] Gemini embedding warmed up")
        return _WARMED_UP


class EmbeddingClient:
    """
    Backward-compatible wrapper for existing call sites.
    """

    async def get_embedding(self, text: str, retries: int = 3) -> list[float] | None:
        return await get_embedding(text=text, retries=retries)

    async def warmup_once(self) -> bool:
        return await warmup_once()
