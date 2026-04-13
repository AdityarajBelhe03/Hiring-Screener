import os
import asyncio
from typing import List, Optional
from sentence_transformers import SentenceTransformer
from dotenv import load_dotenv

load_dotenv()

# Global model instance (Lazy loaded)
_MODEL: Optional[SentenceTransformer] = None
_MODEL_LOCK = asyncio.Lock()
_MODEL_NAME = os.environ.get("LOCAL_EMBED_MODEL", "all-MiniLM-L6-v2")

async def _get_model() -> SentenceTransformer:
    """Singleton model loader to avoid memory spikes."""
    global _MODEL
    if _MODEL is None:
        async with _MODEL_LOCK:
            if _MODEL is None:
                print(f"[EMBEDDING] Loading local model: {_MODEL_NAME}...")
                # Run CPU-heavy load in a thread to keep event loop free
                _MODEL = await asyncio.to_thread(SentenceTransformer, _MODEL_NAME)
                print(f"[EMBEDDING] Model loaded successfully.")
    return _MODEL

async def get_embedding(text: str, retries: int = 3) -> Optional[List[float]]:
    """
    Generate embeddings using local sentence-transformers model.
    """
    if not text or not text.strip():
        return []

    model = await _get_model()
    
    try:
        # Encode is CPU-bound, run in thread
        embedding = await asyncio.to_thread(model.encode, text)
        return embedding.tolist()
    except Exception as e:
        print(f"[EMBEDDING] Failed to generate embedding: {e}")
        return None

async def warmup_once() -> bool:
    """Pre-loads the model into memory."""
    try:
        await _get_model()
        return True
    except Exception as e:
        print(f"[EMBEDDING] Warmup failed: {e}")
        return False

class EmbeddingClient:
    """
    Backward-compatible wrapper for existing call sites.
    """
    async def get_embedding(self, text: str, retries: int = 3) -> Optional[List[float]]:
        return await get_embedding(text=text, retries=retries)

    async def warmup_once(self) -> bool:
        return await warmup_once()
