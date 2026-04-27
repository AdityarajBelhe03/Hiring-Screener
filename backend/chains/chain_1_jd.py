import json
import os
import re

from langchain_core.prompts import ChatPromptTemplate

from config.models import CHAIN_1_LLM, ainvoke_with_limit
from schemas.models import JDCriteria


def get_chain_1_prompt() -> ChatPromptTemplate:
    prompt_version = os.environ.get("PROMPT_VERSION", "v1")
    prompt_path = os.path.join(
        os.path.dirname(__file__), "..", "prompts", prompt_version, "chain_1_jd_extraction.txt"
    )

    with open(prompt_path, "r", encoding="utf-8") as f:
        system_prompt = f.read()

    return ChatPromptTemplate.from_messages(
        [
            ("system", system_prompt),
            ("human", "Here is the raw JD text:\n\n{raw_jd}"),
        ]
    )


chain_1_structured_extractor = get_chain_1_prompt() | CHAIN_1_LLM.with_structured_output(JDCriteria)
chain_1_raw_extractor = get_chain_1_prompt() | CHAIN_1_LLM


def _response_text(response) -> str:
    if isinstance(response, str):
        return response
    content = getattr(response, "content", "")
    if isinstance(content, str):
        return content
    if isinstance(content, list):
        parts: list[str] = []
        for item in content:
            if isinstance(item, str):
                parts.append(item)
            elif isinstance(item, dict):
                text = item.get("text")
                if isinstance(text, str):
                    parts.append(text)
        return "\n".join(parts)
    return str(content)


def _safe_parse_json(text: str):
    clean = (text or "").strip()
    if not clean:
        return {}

    clean = re.sub(r"^```[a-zA-Z]*\n?", "", clean)
    clean = re.sub(r"\n?```$", "", clean)
    clean = clean.strip()

    start_obj = clean.find("{")
    start_arr = clean.find("[")
    starts = [idx for idx in (start_obj, start_arr) if idx != -1]
    if starts:
        clean = clean[min(starts):]

    try:
        return json.loads(clean)
    except Exception:
        pass

    try:
        from json_repair import repair_json

        repaired = repair_json(clean)
        return json.loads(repaired)
    except Exception:
        return {}


def _safe_weight(value) -> float | None:
    if isinstance(value, (int, float)):
        number = float(value)
    elif isinstance(value, str):
        text = value.strip().replace("%", "")
        if not text:
            return None
        try:
            number = float(text)
        except Exception:
            return None
    else:
        return None

    if number <= 0:
        return None
    if number > 1.0 and number <= 100:
        number = number / 100.0
    return max(0.01, min(1.0, number))


def _normalize_criterion_type(value, criterion_name: str) -> str:
    raw = str(value or "").strip().lower()
    if raw in {"technical", "meta"}:
        return raw

    name = criterion_name.lower()
    meta_markers = (
        "communication",
        "leadership",
        "ownership",
        "collaboration",
        "learning",
        "trajectory",
        "seniority",
        "culture",
    )
    if any(marker in name for marker in meta_markers):
        return "meta"
    return "technical"


def _normalize_role_type(value) -> str:
    raw = str(value or "").strip().lower()
    if raw in {"technical", "non_technical"}:
        return raw
    if raw in {"non-technical", "non technical", "business"}:
        return "non_technical"
    return "technical"


def _normalize_seniority(value) -> str:
    raw = str(value or "").strip().lower()
    if raw in {"junior", "mid", "senior"}:
        return raw
    if raw in {"entry", "entry-level", "associate"}:
        return "junior"
    if raw in {"lead", "staff", "principal"}:
        return "senior"
    return "mid"


def _infer_seniority_from_raw_jd(raw_jd: str) -> str | None:
    """
    Deterministically infer seniority from explicit years in JD text.
    This prevents LLM drift (e.g., JD says 1-3 years but model outputs senior).
    """
    text = str(raw_jd or "")
    if not text.strip():
        return None

    lower = text.lower()
    # e.g. "1-3 years", "1 to 3 yrs", "2–4 years"
    range_matches = re.findall(
        r"(\d+(?:\.\d+)?)\s*(?:-|–|—|to)\s*(\d+(?:\.\d+)?)\s*(?:\+)?\s*(?:years?|yrs?)",
        lower,
    )
    max_year = None
    if range_matches:
        try:
            max_year = max(float(upper) for _, upper in range_matches)
        except Exception:
            max_year = None

    # e.g. "at least 5 years", "minimum 4 years", "3+ years"
    floor_matches = re.findall(
        r"(?:at\s+least|min(?:imum)?(?:\s+of)?|over|more\s+than)?\s*(\d+(?:\.\d+)?)\s*\+?\s*(?:years?|yrs?)",
        lower,
    )
    min_year = None
    if floor_matches:
        try:
            min_year = min(float(value) for value in floor_matches)
        except Exception:
            min_year = None

    # Prefer explicit range when available.
    if max_year is not None:
        if max_year <= 3:
            return "junior"
        if max_year <= 6:
            return "mid"
        return "senior"

    if min_year is not None:
        if min_year < 3:
            return "junior"
        if min_year < 6:
            return "mid"
        return "senior"

    return None


def _normalize_jd_payload(data, raw_jd: str = "") -> dict:
    payload = data if isinstance(data, dict) else {}
    raw_criteria = payload.get("criteria")
    if not isinstance(raw_criteria, list) and isinstance(data, list):
        raw_criteria = data
    if not isinstance(raw_criteria, list):
        raw_criteria = payload.get("requirements")
    if not isinstance(raw_criteria, list):
        raw_criteria = []

    criteria: list[dict] = []
    for item in raw_criteria:
        if isinstance(item, str):
            name = item.strip()
            if not name:
                continue
            criteria.append(
                {
                    "name": name,
                    "weight": None,
                    "type": _normalize_criterion_type(None, name),
                }
            )
            continue
        if not isinstance(item, dict):
            continue

        name = str(
            item.get("name")
            or item.get("criterion")
            or item.get("requirement")
            or item.get("text")
            or ""
        ).strip()
        if not name:
            continue
        criteria.append(
            {
                "name": name,
                "weight": _safe_weight(item.get("weight") or item.get("importance") or item.get("score")),
                "type": _normalize_criterion_type(item.get("type") or item.get("category"), name),
            }
        )

    if not criteria:
        criteria = [{"name": "Core technical fit", "weight": 1.0, "type": "technical"}]

    missing_weight_indices = [idx for idx, c in enumerate(criteria) if c.get("weight") is None]
    fixed_weight_sum = sum(float(c.get("weight") or 0.0) for c in criteria if c.get("weight") is not None)
    remaining = max(0.0, 1.0 - fixed_weight_sum)
    fallback_weight = (remaining / len(missing_weight_indices)) if missing_weight_indices else 0.0
    if fallback_weight <= 0:
        fallback_weight = 1.0 / max(1, len(criteria))
    for idx in missing_weight_indices:
        criteria[idx]["weight"] = fallback_weight

    total = sum(float(c.get("weight") or 0.0) for c in criteria)
    if total <= 0:
        equal = 1.0 / max(1, len(criteria))
        for c in criteria:
            c["weight"] = equal
    else:
        for c in criteria:
            c["weight"] = max(0.01, min(1.0, float(c.get("weight") or 0.0) / total))

    model_seniority = _normalize_seniority(payload.get("seniority"))
    inferred_seniority = _infer_seniority_from_raw_jd(raw_jd)
    seniority = inferred_seniority or model_seniority

    return {
        "criteria": criteria,
        "role_type": _normalize_role_type(payload.get("role_type")),
        "seniority": seniority,
    }


async def extract_criteria_from_jd(raw_jd: str) -> JDCriteria:
    """
    Executes Chain 1: parses raw JD text into structured JDCriteria.
    """
    try:
        result = await ainvoke_with_limit(chain_1_structured_extractor, {"raw_jd": raw_jd})
        if isinstance(result, JDCriteria):
            normalized = result.model_dump()
            inferred_seniority = _infer_seniority_from_raw_jd(raw_jd)
            if inferred_seniority:
                normalized["seniority"] = inferred_seniority
            return JDCriteria.model_validate(normalized)
        if isinstance(result, dict):
            return JDCriteria.model_validate(_normalize_jd_payload(result, raw_jd=raw_jd))
    except Exception as structured_err:
        print(f"[CHAIN1] Structured output parse failed, falling back to raw JSON parse: {structured_err}")

    raw_response = await ainvoke_with_limit(chain_1_raw_extractor, {"raw_jd": raw_jd})
    parsed = _safe_parse_json(_response_text(raw_response))
    normalized = _normalize_jd_payload(parsed, raw_jd=raw_jd)
    return JDCriteria.model_validate(normalized)
