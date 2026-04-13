import asyncio
import os
import random
import re
from langchain_openai import ChatOpenAI
from dotenv import load_dotenv

from services.token_budget import groq_token_budget

load_dotenv()

def _build_llm(temperature: float, max_tokens: int | None = None) -> ChatOpenAI:
    """
    Build LLM client via OpenAI-compatible endpoint.
    Supports both GEMINI_* and GROQ_* environment variables.
    Defaults to gemini-1.5-flash which has high free-tier quotas.
    """
    api_key = os.environ.get("GEMINI_API_KEY") or os.environ.get("GROQ_API_KEY")
    if not api_key:
        raise RuntimeError("Neither GEMINI_API_KEY nor GROQ_API_KEY is set.")

    base_url = os.environ.get("GEMINI_BASE_URL") or os.environ.get("GROQ_BASE_URL", "https://generativelanguage.googleapis.com/v1beta/openai/")
    model = os.environ.get("GEMINI_MODEL_NAME") or os.environ.get("GROQ_MODEL_NAME") or "gemini-1.5-flash"
    default_max_tokens = int(os.environ.get("LLM_MAX_TOKENS", "8000"))

    return ChatOpenAI(
        model=model,
        api_key=api_key,
        base_url=base_url,
        temperature=temperature,
        max_retries=1,
        request_timeout=120,
        max_tokens=max_tokens if max_tokens is not None else default_max_tokens,
    )

_CHAIN_1_LLM = None
_CHAIN_2_LLM = None
_CHAIN_3A_LLM = None
_CHAIN_3B_LLM = None
_CHAIN_4_LLM = None

def _get_llm(cache_attr: str, temperature: float) -> ChatOpenAI:
    global _CHAIN_1_LLM, _CHAIN_2_LLM, _CHAIN_3A_LLM, _CHAIN_3B_LLM, _CHAIN_4_LLM
    current = globals()[cache_attr]
    if current is None:
        globals()[cache_attr] = _build_llm(temperature)
    return globals()[cache_attr]

def get_chain_1_llm() -> ChatOpenAI: return _get_llm("_CHAIN_1_LLM", temperature=0.1)
def get_chain_3a_llm() -> ChatOpenAI: return _get_llm("_CHAIN_3A_LLM", temperature=0.3)
def get_chain_3b_llm() -> ChatOpenAI: return _get_llm("_CHAIN_3B_LLM", temperature=0.3)
def get_chain_4_llm() -> ChatOpenAI: return _get_llm("_CHAIN_4_LLM", temperature=0.1)

def get_chain_2_llm() -> ChatOpenAI:
    # Chain 2 parses a full resume into JSON. It needs a larger
    # max_tokens budget to prevent truncation on long resumes.
    chain2_max = int(os.environ.get("CHAIN2_MAX_TOKENS", "24000"))
    global _CHAIN_2_LLM
    if _CHAIN_2_LLM is None:
        _CHAIN_2_LLM = _build_llm(temperature=0.1, max_tokens=chain2_max)
    return _CHAIN_2_LLM

from langchain_core.runnables import Runnable

def _make_lazy_llm(getter_fn):
    class LazyProxy(Runnable):
        def invoke(self, *args, **kwargs):
            return getter_fn().invoke(*args, **kwargs)
        async def ainvoke(self, *args, **kwargs):
            return await getter_fn().ainvoke(*args, **kwargs)
        def stream(self, *args, **kwargs):
            return getter_fn().stream(*args, **kwargs)
        async def astream(self, *args, **kwargs):
            return await getter_fn().astream(*args, **kwargs)
        def batch(self, *args, **kwargs):
            return getter_fn().batch(*args, **kwargs)
        async def abatch(self, *args, **kwargs):
            return await getter_fn().abatch(*args, **kwargs)
        def bind(self, **kwargs):
            # Chains sometimes use bind() at import time.
            # If so, this triggers build_groq_llm()!
            # Let's hope bind isn't used at module level, else it breaks lazy init.
            return getter_fn().bind(**kwargs)
        def with_structured_output(self, *args, **kwargs):
            # This is often used at module level in LangChain (e.g., llm.with_structured_output(...) )
            # We MUST defer this. But with_structured_output returns a new Runnable.
            # If we just evaluate getter_fn(), it builds the LLM immediately!
            class StructuredProxy(Runnable):
                def invoke(self, *iargs, **ikwargs):
                    return getter_fn().with_structured_output(*args, **kwargs).invoke(*iargs, **ikwargs)
                async def ainvoke(self, *iargs, **ikwargs):
                    return await getter_fn().with_structured_output(*args, **kwargs).ainvoke(*iargs, **ikwargs)
            return StructuredProxy()
        
        def __getattr__(self, name):
            return getattr(getter_fn(), name)

    return LazyProxy()

CHAIN_1_LLM = _make_lazy_llm(get_chain_1_llm)
CHAIN_2_LLM = _make_lazy_llm(get_chain_2_llm)
CHAIN_3A_LLM = _make_lazy_llm(get_chain_3a_llm)
CHAIN_3B_LLM = _make_lazy_llm(get_chain_3b_llm)
CHAIN_4_LLM = _make_lazy_llm(get_chain_4_llm)

# Global chain-call concurrency cap to prevent provider-side throttling
# during large candidate fan-out. Tune via env in production.
LLM_CHAIN_MAX_CONCURRENCY = max(1, int(os.environ.get("LLM_CHAIN_MAX_CONCURRENCY", "50")))
LLM_CHAIN_SEMAPHORE = asyncio.Semaphore(LLM_CHAIN_MAX_CONCURRENCY)
LLM_RATE_LIMIT_MAX_RETRIES = max(1, int(os.environ.get("LLM_RATE_LIMIT_MAX_RETRIES", "4")))
LLM_RATE_LIMIT_BASE_DELAY = max(0.25, float(os.environ.get("LLM_RATE_LIMIT_BASE_DELAY", "1.5")))


def _is_rate_limit_error(exc: Exception) -> bool:
    text = str(exc).lower()
    markers = (
        "rate limit",
        "rate_limit_exceeded",
        "too many requests",
        "429",
        "503",  # High demand
        "tpm",
        "tpd",
        "tokens per minute",
        "tokens per day",
    )
    return any(marker in text for marker in markers)


def _is_tpd_error(exc: Exception) -> bool:
    text = str(exc).lower()
    markers = (
        "tokens per day",
        "tpd",
        "daily quota",
        "per day",
    )
    return any(marker in text for marker in markers)


def _extract_retry_after_seconds(exc: Exception) -> float | None:
    text = str(exc)
    patterns = (
        r"try again in\s*([0-9]+(?:\.[0-9]+)?)s",
        r"retry[_\s-]?after[:\s]*([0-9]+(?:\.[0-9]+)?)",
    )
    for pattern in patterns:
        match = re.search(pattern, text, re.IGNORECASE)
        if not match:
            continue
        try:
            return float(match.group(1))
        except Exception:
            continue
    return None


async def ainvoke_with_limit(chain, payload):
    """
    Invoke an LLM chain with:
      1. Global concurrency cap (LLM_CHAIN_SEMAPHORE)
      2. Token budget check (groq_token_budget) — auto-waits when approaching TPM limit
      3. Exponential backoff on rate limit errors
    """
    estimated_tokens = int(os.environ.get("LLM_ESTIMATED_TOKENS_PER_CALL", "600"))

    async with LLM_CHAIN_SEMAPHORE:
        # Check if we are using Groq (to apply token budget throttling)
        is_groq = "groq" in (os.environ.get("GEMINI_BASE_URL") or os.environ.get("GROQ_BASE_URL", "")).lower()

        last_error: Exception | None = None
        for attempt in range(1, LLM_RATE_LIMIT_MAX_RETRIES + 1):
            try:
                if is_groq:
                    await groq_token_budget.acquire(estimated_tokens)
                
                result = await chain.ainvoke(payload)

                # If successful and it's Groq, record if we can extract usage (optional)
                if is_groq and hasattr(result, "usage_metadata"):
                    actual = result.usage_metadata.get("total_tokens", estimated_tokens)
                    await groq_token_budget.record(actual)

                return result

            except Exception as exc:
                last_error = exc
                if _is_tpd_error(exc):
                    print(f"[LLM] Daily quota (TPD) exhausted — not retrying")
                    raise

                if not _is_rate_limit_error(exc) or attempt >= LLM_RATE_LIMIT_MAX_RETRIES:
                    raise

                retry_after = _extract_retry_after_seconds(exc) or 0.0
                exp_backoff = LLM_RATE_LIMIT_BASE_DELAY * (2 ** (attempt - 1))
                wait_seconds = max(retry_after, exp_backoff) + random.uniform(0.0, 0.35)
                print(
                    f"[LLM] Rate-limited (attempt {attempt}/{LLM_RATE_LIMIT_MAX_RETRIES}); "
                    f"retrying in {wait_seconds:.2f}s"
                )
                await asyncio.sleep(wait_seconds)

        if last_error:
            raise last_error
        raise RuntimeError("ainvoke_with_limit exhausted retries without exception")
