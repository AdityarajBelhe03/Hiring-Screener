import asyncio
import os
import random
import re
from langchain_openai import ChatOpenAI
from dotenv import load_dotenv

from services.token_budget import groq_token_budget

load_dotenv()

GROQ_MODEL_NAME = os.environ.get("GROQ_MODEL_NAME", "openai/gpt-oss-120b")
GROQ_API_KEY = os.environ.get("GROQ_API_KEY")
GROQ_BASE_URL = os.environ.get("GROQ_BASE_URL", "https://api.groq.com/openai/v1")


def build_groq_llm(temperature: float) -> ChatOpenAI:
    return ChatOpenAI(
        model=GROQ_MODEL_NAME,
        api_key=GROQ_API_KEY,
        base_url=GROQ_BASE_URL,
        temperature=temperature,
        # Keep provider retries low; we do explicit rate-limit backoff below.
        max_retries=1,
        request_timeout=60,
    )


# All chains use Groq GPT-OSS 120B (OpenAI-compatible API surface).
CHAIN_1_LLM = build_groq_llm(temperature=0.1)
CHAIN_2_LLM = build_groq_llm(temperature=0.1)
CHAIN_3A_LLM = build_groq_llm(temperature=0.3)
CHAIN_3B_LLM = build_groq_llm(temperature=0.3)
CHAIN_4_LLM = build_groq_llm(temperature=0.1)

# Global chain-call concurrency cap to prevent provider-side throttling
# during large candidate fan-out. Tune via env in production.
LLM_CHAIN_MAX_CONCURRENCY = max(1, int(os.environ.get("LLM_CHAIN_MAX_CONCURRENCY", "2")))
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
        # Wait until there is TPM budget available before issuing the call.
        await groq_token_budget.acquire(estimated_tokens=estimated_tokens)

        last_error: Exception | None = None
        for attempt in range(1, LLM_RATE_LIMIT_MAX_RETRIES + 1):
            try:
                result = await chain.ainvoke(payload)

                # Optionally refine the recorded token count with actual usage.
                try:
                    if hasattr(result, "usage_metadata"):
                        actual = getattr(result.usage_metadata, "total_tokens", estimated_tokens)
                        await groq_token_budget.record(actual_tokens=actual)
                except Exception:
                    pass  # recording is optional — never fail the call over it

                return result

            except Exception as exc:
                last_error = exc
                if _is_tpd_error(exc):
                    print("[LLM] Daily token quota exhausted; not retrying.")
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
