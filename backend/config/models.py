import os
import asyncio
from langchain_openai import ChatOpenAI
from dotenv import load_dotenv

load_dotenv()

OPENROUTER_MODEL_NAME = os.environ.get("OPENROUTER_MODEL_NAME", "openai/gpt-oss-120b:free")
OPENROUTER_API_KEY = os.environ.get("OPENROUTER_API_KEY")
OPENROUTER_BASE_URL = os.environ.get("OPENROUTER_BASE_URL", "https://openrouter.ai/api/v1")
OPENROUTER_REASONING_ENABLED = os.environ.get("OPENROUTER_REASONING_ENABLED", "1") == "1"
OPENROUTER_APP_NAME = os.environ.get("OPENROUTER_APP_NAME", "hiring-screener")
OPENROUTER_HTTP_REFERER = os.environ.get("OPENROUTER_HTTP_REFERER", "http://localhost:8000")


def build_openrouter_llm(temperature: float) -> ChatOpenAI:
    kwargs = {}
    if OPENROUTER_REASONING_ENABLED:
        kwargs["reasoning"] = {"enabled": True}

    return ChatOpenAI(
        model=OPENROUTER_MODEL_NAME,
        api_key=OPENROUTER_API_KEY,
        base_url=OPENROUTER_BASE_URL,
        temperature=temperature,
        max_retries=3,
        request_timeout=60,
        default_headers={
            "HTTP-Referer": OPENROUTER_HTTP_REFERER,
            "X-Title": OPENROUTER_APP_NAME,
        },
        **kwargs,
    )


# All chains now use OpenRouter GPT-OSS.
CHAIN_1_LLM = build_openrouter_llm(temperature=0.1)
CHAIN_2_LLM = build_openrouter_llm(temperature=0.1)
CHAIN_3A_LLM = build_openrouter_llm(temperature=0.3)
CHAIN_3B_LLM = build_openrouter_llm(temperature=0.3)
CHAIN_4_LLM = build_openrouter_llm(temperature=0.1)

# Global chain-call concurrency cap to prevent provider-side throttling
# during large candidate fan-out. Tune via env in production.
LLM_CHAIN_MAX_CONCURRENCY = max(1, int(os.environ.get("LLM_CHAIN_MAX_CONCURRENCY", "5")))
LLM_CHAIN_SEMAPHORE = asyncio.Semaphore(LLM_CHAIN_MAX_CONCURRENCY)


async def ainvoke_with_limit(chain, payload: dict):
    async with LLM_CHAIN_SEMAPHORE:
        return await chain.ainvoke(payload)
