import json
import os
import re

from langchain_core.prompts import ChatPromptTemplate

from config.models import CHAIN_3A_LLM, ainvoke_with_limit
from schemas.models import Chain3AInput, Chain3AOutput


def get_chain_3a_prompt() -> ChatPromptTemplate:
    prompt_version = os.environ.get("PROMPT_VERSION", "v1")
    prompt_path = os.path.join(
        os.path.dirname(__file__), "..", "prompts", prompt_version, "chain_3a_reasoning.txt"
    )

    with open(prompt_path, "r") as f:
        system_prompt = f.read()

    return ChatPromptTemplate.from_messages(
        [
            ("system", system_prompt),
            (
                "human",
                "CANDIDATE PROFILE:\n{candidate_profile_json}\n\n"
                "SCORING PATH:\n{scoring_path}\n\n"
                "META CRITERIA TO SCORE:\n{meta_criteria_list}\n\n"
                "POOL CONTEXT:\n{pool_summary}",
            ),
        ]
    )


chain_3a_assessor = get_chain_3a_prompt() | CHAIN_3A_LLM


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


def _safe_parse_json(text: str) -> dict:
    clean = (text or "").strip()
    if not clean:
        return {}

    clean = re.sub(r"^```[a-zA-Z]*\n?", "", clean)
    clean = re.sub(r"\n?```$", "", clean)
    clean = clean.strip()

    start = clean.find("{")
    end = clean.rfind("}")
    if start != -1 and end != -1 and end > start:
        clean = clean[start : end + 1]

    try:
        parsed = json.loads(clean)
        return parsed if isinstance(parsed, dict) else {}
    except Exception:
        pass

    try:
        from json_repair import repair_json

        repaired = repair_json(clean)
        parsed = json.loads(repaired)
        return parsed if isinstance(parsed, dict) else {}
    except Exception:
        return {}


def _safe_float(value, default: float = 0.0) -> float:
    try:
        return float(value)
    except (TypeError, ValueError):
        return default


def _normalize_company_quality(value) -> str:
    raw = str(value or "").strip().lower()
    if raw in {"startup", "smb", "enterprise", "top-tier", "mixed"}:
        return raw
    if raw in {"top tier", "top_tier"}:
        return "top-tier"
    return "mixed"


def _normalize_simple_enum(value, allowed: set[str], default: str) -> str:
    raw = str(value or "").strip().lower()
    if raw in allowed:
        return raw
    return default


def _normalize_recommendation(value) -> str:
    raw = str(value or "").strip().lower()
    if raw == "prioritise":
        return "Prioritise"
    if raw == "consider":
        return "Consider"
    if raw in {"probe before deciding", "probe_before_deciding"}:
        return "Probe Before Deciding"
    return "Consider"


def _to_string_list(value) -> list[str]:
    if isinstance(value, list):
        out = [str(item).strip() for item in value if str(item).strip()]
        return out[:5]
    if isinstance(value, str):
        text = value.strip()
        return [text] if text else []
    return []


def _normalize_chain3a_payload(data: dict, meta_criteria: list[str]) -> dict:
    payload = data if isinstance(data, dict) else {}

    # Normalize meta scores against requested criteria.
    raw_meta_scores = payload.get("meta_scores")
    criteria_from_payload = []
    if isinstance(raw_meta_scores, list):
        criteria_from_payload = raw_meta_scores
    elif isinstance(raw_meta_scores, dict):
        criteria_from_payload = [
            {"criterion": key, "score": val}
            for key, val in raw_meta_scores.items()
        ]

    normalized_meta_scores = []
    for criterion in meta_criteria:
        matched = None
        for item in criteria_from_payload:
            if not isinstance(item, dict):
                continue
            name = str(item.get("criterion") or "").strip()
            if name.lower() == criterion.lower():
                matched = item
                break
        score = _safe_float((matched or {}).get("score"), 0.4)
        score = max(0.0, min(1.0, score))
        reasoning = str((matched or {}).get("reasoning") or "Scored from available resume evidence.").strip()
        normalized_meta_scores.append(
            {
                "criterion": criterion,
                "score": score,
                "reasoning": reasoning,
            }
        )

    if not normalized_meta_scores:
        normalized_meta_scores = [
            {
                "criterion": "Overall meta fit",
                "score": 0.4,
                "reasoning": "Insufficient evidence for detailed meta scoring.",
            }
        ]

    hr = payload.get("hr_assessment")
    if not isinstance(hr, dict):
        hr = {}
    exp = hr.get("experience") if isinstance(hr.get("experience"), dict) else {}
    edu = hr.get("education") if isinstance(hr.get("education"), dict) else {}
    location = hr.get("location") if isinstance(hr.get("location"), dict) else {}
    trajectory = hr.get("trajectory") if isinstance(hr.get("trajectory"), dict) else {}

    normalized_hr = {
        "experience": {
            "total_relevant_years": max(0.0, _safe_float(exp.get("total_relevant_years"), 0.0)),
            "company_quality": _normalize_company_quality(exp.get("company_quality")),
            "seniority_progression": _normalize_simple_enum(
                exp.get("seniority_progression"),
                {"strong", "steady", "lateral", "declining"},
                "steady",
            ),
            "employment_gaps": _normalize_simple_enum(
                exp.get("employment_gaps"),
                {"none", "minor", "significant"},
                "none",
            ),
            "recent_role_relevance": _normalize_simple_enum(
                exp.get("recent_role_relevance"),
                {"high", "medium", "low"},
                "medium",
            ),
        },
        "education": {
            "degree": str(edu.get("degree") or "Unknown").strip() or "Unknown",
            "institution": str(edu.get("institution") or "Unknown").strip() or "Unknown",
            "institution_tier": _normalize_simple_enum(
                edu.get("institution_tier"),
                {"world-class", "strong-regional", "average", "unknown"},
                "unknown",
            ),
            "relevance": _normalize_simple_enum(
                edu.get("relevance"),
                {"high", "medium", "low"},
                "medium",
            ),
            "graduation_year": str(edu.get("graduation_year") or "Unknown").strip() or "Unknown",
        },
        "location": {
            "candidate_location": location.get("candidate_location"),
            "location_flag": _normalize_simple_enum(
                location.get("location_flag"),
                {"none", "remote-possible", "relocation-needed", "unknown"},
                "unknown",
            ),
        },
        "trajectory": {
            "direction": _normalize_simple_enum(
                trajectory.get("direction"),
                {"toward-role", "lateral", "away-from-role"},
                "lateral",
            ),
            "risk": _normalize_simple_enum(
                trajectory.get("risk"),
                {"overqualified", "well-matched", "underqualified", "unclear"},
                "unclear",
            ),
        },
    }

    raw_points = payload.get("hire_recommendation_points") or []
    hire_points = [str(p).strip() for p in raw_points if isinstance(p, (str, bytes)) and str(p).strip()][:7]

    return {
        "meta_scores": normalized_meta_scores,
        "hr_assessment": normalized_hr,
        "standout_signals": _to_string_list(payload.get("standout_signals")),
        "concerns": _to_string_list(payload.get("concerns")),
        "pool_context": str(payload.get("pool_context") or "No pool comparison available.").strip(),
        "recommendation": _normalize_recommendation(payload.get("recommendation")),
        "hire_recommendation_points": hire_points,
        "linkedin_url": payload.get("linkedin_url") or None,
    }


async def run_chain_3a(payload: Chain3AInput | dict) -> Chain3AOutput:
    """Execute Chain 3A for meta scoring + HR assessment + recommendation."""
    data = payload.model_dump() if isinstance(payload, Chain3AInput) else payload

    # Use pre-slimmed profile when provided by caller.
    candidate_profile = data.get("candidate_profile")
    if not isinstance(candidate_profile, dict):
        candidate_profile = data

    pool = data.get("all_candidates_summary", [])
    slim_pool = []
    if isinstance(pool, list):
        for item in pool[:12]:
            if not isinstance(item, dict):
                continue
            slim_pool.append(
                {
                    "name": item.get("name"),
                    "aggregate_score": item.get("aggregate_score"),
                }
            )

    candidate_profile_json = json.dumps(candidate_profile, default=str, separators=(",", ":"))
    meta_criteria_list = json.dumps(data.get("meta_criteria", []), default=str, separators=(",", ":"))
    pool_summary = json.dumps(slim_pool, default=str, separators=(",", ":"))
    scoring_path = str(data.get("scoring_path") or candidate_profile.get("scoring_path") or "").strip()

    from datetime import datetime
    today_date = datetime.now().strftime("%B %d, %Y")

    response = await ainvoke_with_limit(chain_3a_assessor, 
        {
            "candidate_profile_json": candidate_profile_json,
            "scoring_path": scoring_path,
            "meta_criteria_list": meta_criteria_list,
            "pool_summary": pool_summary,
            "today_date": today_date,
        }
    )
    content = _response_text(response)
    parsed = _safe_parse_json(content)
    normalized = _normalize_chain3a_payload(
        parsed,
        [str(item).strip() for item in data.get("meta_criteria", []) if str(item).strip()],
    )
    return Chain3AOutput.model_validate(normalized)
