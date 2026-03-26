import asyncio
import json
import os
import re

from config.models import CHAIN_2_LLM, ainvoke_with_limit
from services.supabase_client import supabase
from schemas.models import (
    ConsistencyReport,
    DepthSignals,
    GitHubExtractionStatus,
    QuantitativeClaims,
    ScoringPath,
    WritingQualityScore,
)
from schemas.state import CandidateState


def load_prompt(filename: str) -> str:
    path = os.path.join(
        os.path.dirname(__file__),
        "..",
        "prompts",
        "v1",
        filename,
    )
    with open(path, encoding="utf-8") as f:
        return f.read()


CONSISTENCY_PROMPT = load_prompt("consistency_analysis.txt")
DEPTH_PROMPT = load_prompt("depth_extraction.txt")
QUANT_PROMPT = load_prompt("quantitative_mining.txt")
WRITING_PROMPT = load_prompt("writing_quality.txt")
CRITERION_SCORING_PROMPT = load_prompt("criterion_scoring.txt")

ANALYSIS_SEMAPHORE = asyncio.Semaphore(
    max(1, int(os.environ.get("ANALYSIS_MAX_CONCURRENCY", "20")))
)
CRITERION_SCORING_SEMAPHORE = asyncio.Semaphore(
    max(1, int(os.environ.get("CRITERION_SCORING_MAX_CONCURRENCY", "10")))
)

CONSISTENCY_MAX_CHARS = max(1500, int(os.environ.get("CONSISTENCY_MAX_CHARS", "3500")))
DEPTH_MAX_CHARS = max(1500, int(os.environ.get("DEPTH_MAX_CHARS", "3000")))
QUANT_MAX_CHARS = max(1500, int(os.environ.get("QUANT_MAX_CHARS", "3500")))
WRITING_MAX_CHARS = max(1200, int(os.environ.get("WRITING_MAX_CHARS", "3000")))
CRITERION_RESUME_MAX_CHARS = max(800, int(os.environ.get("CRITERION_RESUME_MAX_CHARS", "1400")))
CRITERION_SUMMARY_MAX_CHARS = max(200, int(os.environ.get("CRITERION_SUMMARY_MAX_CHARS", "400")))
QUANT_LOCAL_MAX_RETRIES = max(1, int(os.environ.get("QUANT_LOCAL_MAX_RETRIES", "2")))


def safe_parse_json(text: str, fallback: dict) -> dict:
    raw = str(text or "")
    if not raw.strip():
        print("[ANALYSIS] Empty response from LLM")
        return fallback

    try:
        clean = raw.strip()

        # Strip markdown code fences (```json ... ```, ``` ... ```, etc.)
        clean = re.sub(r"^```[a-zA-Z]*\n?", "", clean)
        clean = re.sub(r"\n?```$", "", clean)
        clean = clean.strip()

        if not clean:
            return fallback

        # Extract the largest JSON object-like slice if there is surrounding text.
        start = clean.find("{")
        end = clean.rfind("}")
        if start != -1 and end != -1 and end > start:
            clean = clean[start : end + 1]

        # Try direct parse first.
        try:
            return json.loads(clean)
        except json.JSONDecodeError:
            pass

        # Try auto-repair for malformed LLM JSON.
        try:
            from json_repair import repair_json

            repaired = repair_json(clean)
            return json.loads(repaired)
        except ImportError:
            pass
        except Exception:
            pass

        # Last resort: attempt partial close-and-parse.
        print("[ANALYSIS] Attempting partial parse...")
        partial = extract_partial_json(clean)
        if partial is not None:
            return partial

        print("[ANALYSIS] JSON parse failed — using fallback")
        print(f"[ANALYSIS] Raw response preview: {raw[:300]}")
        return fallback
    except json.JSONDecodeError as e:
        print(f"[ANALYSIS] JSON parse failed: {e}")
        print(f"[ANALYSIS] Raw response preview: {raw[:300]}")
        return fallback
    except Exception as e:
        print(f"[ANALYSIS] Unexpected error: {e}")
        return fallback


def extract_partial_json(text: str) -> dict | None:
    """
    Last resort parser: try to close unbalanced JSON strings/brackets/braces.
    """
    try:
        open_braces = text.count("{") - text.count("}")
        open_brackets = text.count("[") - text.count("]")

        closed = text.rstrip()
        if closed and not closed.endswith("}") and not closed.endswith('"'):
            closed += '"'

        if open_brackets > 0:
            closed += "]" * open_brackets
        if open_braces > 0:
            closed += "}" * open_braces

        return json.loads(closed)
    except Exception:
        return None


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


async def _invoke_prompt(prompt: str):
    async with ANALYSIS_SEMAPHORE:
        return await ainvoke_with_limit(CHAIN_2_LLM, prompt)


def _is_rate_limited_error(exc: Exception) -> bool:
    text = str(exc).lower()
    return any(
        marker in text
        for marker in ("rate limit", "rate_limit_exceeded", "429", "tpm", "tokens per minute")
    )


def _extract_retry_after_seconds(exc: Exception) -> float | None:
    text = str(exc)
    patterns = (
        r"try again in\s*([0-9]+(?:\.[0-9]+)?)s",
        r"retry[_\s-]?after[:\s]*([0-9]+(?:\.[0-9]+)?)",
    )
    for pattern in patterns:
        match = re.search(pattern, text, re.IGNORECASE)
        if match:
            try:
                return float(match.group(1))
            except Exception:
                pass
    return None


async def classify_candidate_node(state: CandidateState) -> dict:
    parsed_claims = state.get("parsed_claims") or {}
    raw_text = state.get("raw_resume_text") or state.get("resume_text") or ""

    github_url = None
    parsed_github_url = parsed_claims.get("github_url") if isinstance(parsed_claims, dict) else None
    if isinstance(parsed_github_url, str) and parsed_github_url.strip():
        github_url = parsed_github_url.strip()

    if not github_url and raw_text:
        pattern = r"https?://(?:www\.)?github\.com/([a-zA-Z0-9_-]+)(?:/[^\s]*)?"
        matches = re.findall(pattern, raw_text, re.IGNORECASE)
        for username in matches:
            if username.lower() not in {"login", "signup", "about", "features", "enterprise"}:
                github_url = f"https://github.com/{username}"
                break

    extraction_status = (
        GitHubExtractionStatus.FOUND_IN_RESUME
        if github_url
        else GitHubExtractionStatus.NOT_IN_RESUME
    )
    scoring_path = (
        ScoringPath.GITHUB_AND_TEXT
        if github_url
        else ScoringPath.TEXT_ONLY
    )

    print(
        f"[CLASSIFY] GitHub: {extraction_status.value} | "
        f"Scoring path: {scoring_path.value}"
    )

    return {
        "github_url": github_url,
        "github_extraction_status": extraction_status.value,
        "scoring_path": scoring_path.value,
    }


CONSISTENCY_FALLBACK = {
    "flags": [],
    "overall_credibility": 0.8,
    "has_critical_flags": False,
    "summary": "Consistency analysis unavailable - using baseline credibility",
}


async def consistency_analysis_node(state: CandidateState) -> dict:
    raw_text = state.get("raw_resume_text") or state.get("resume_text") or ""
    if not raw_text:
        return {"consistency_report": CONSISTENCY_FALLBACK}

    try:
        from datetime import datetime
        today_date = datetime.now().strftime("%B %d, %Y")  # e.g. "March 26, 2026"
        prompt = (
            CONSISTENCY_PROMPT
            .replace("{today_date}", today_date)
            .replace("{resume_text}", raw_text[:CONSISTENCY_MAX_CHARS])
        )
        response = await _invoke_prompt(prompt)
        data = safe_parse_json(_response_text(response), CONSISTENCY_FALLBACK)
        parsed = ConsistencyReport.model_validate(data).model_dump()
        print(f"[CONSISTENCY] Flags found: {len(parsed.get('flags', []))}")
        return {"consistency_report": parsed}
    except Exception as e:
        print(f"[CONSISTENCY] Failed: {e}")
        return {"consistency_report": CONSISTENCY_FALLBACK}


DEPTH_FALLBACK = {"per_skill": {}}


async def depth_extraction_node(state: CandidateState) -> dict:
    parsed_claims = state.get("parsed_claims") or {}
    raw_text = state.get("raw_resume_text") or state.get("resume_text") or ""

    skills_list: list[str] = []
    if isinstance(parsed_claims, dict):
        for skill in parsed_claims.get("skills", []) or []:
            if not isinstance(skill, dict):
                continue
            name = (skill.get("name") or "").strip()
            if name:
                skills_list.append(name)

    if not skills_list:
        return {"depth_signals": DEPTH_FALLBACK}

    resume_content = raw_text[:DEPTH_MAX_CHARS]
    try:
        prompt = (
            DEPTH_PROMPT.replace(
                "{skills_list}",
                "\n".join(f"- {skill}" for skill in skills_list),
            )
            .replace("{resume_content}", resume_content)
        )
        response = await _invoke_prompt(prompt)
        data = safe_parse_json(_response_text(response), DEPTH_FALLBACK)
        parsed = DepthSignals.model_validate(data).model_dump()
        print(f"[DEPTH] Skills analysed: {len(parsed.get('per_skill', {}))}")
        return {"depth_signals": parsed}
    except Exception as e:
        print(f"[DEPTH] Failed: {e}")
        return {"depth_signals": DEPTH_FALLBACK}


QUANT_FALLBACK = {
    "claims": [],
    "scale_score": 0.3,
    "impact_score": 0.3,
    "has_implausible_claims": False,
    "total_boost": 0.0,
}


def _safe_float(value, default: float = 0.0) -> float:
    try:
        return float(value)
    except (TypeError, ValueError):
        return default


def _compute_quantitative_summary_fields(data: dict) -> dict:
    claims_raw = data.get("claims", []) if isinstance(data, dict) else []
    claims = [item for item in claims_raw if isinstance(item, dict)]

    if claims:
        scale_claims = [c for c in claims if c.get("type") == "scale"]
        high_scale = [c for c in scale_claims if c.get("plausibility") == "HIGH"]
        scale_score = (len(high_scale) / max(len(scale_claims), 1)) if scale_claims else 0.3

        impact_claims = [c for c in claims if c.get("type") in {"performance", "business"}]
        high_impact = [c for c in impact_claims if c.get("plausibility") == "HIGH"]
        impact_score = (len(high_impact) / max(len(impact_claims), 1)) if impact_claims else 0.3

        has_implausible_claims = any(c.get("plausibility") == "IMPLAUSIBLE" for c in claims)
        total_boost = min(sum(_safe_float(c.get("boost", 0.0)) for c in claims), 0.15)

        data["scale_score"] = max(0.0, min(1.0, float(scale_score)))
        data["impact_score"] = max(0.0, min(1.0, float(impact_score)))
        data["has_implausible_claims"] = bool(has_implausible_claims)
        data["total_boost"] = float(total_boost)
    else:
        data.setdefault("scale_score", 0.3)
        data.setdefault("impact_score", 0.3)
        data.setdefault("has_implausible_claims", False)
        data.setdefault("total_boost", 0.0)

    return data


async def quantitative_mining_node(state: CandidateState) -> dict:
    raw_text = state.get("raw_resume_text") or state.get("resume_text") or ""
    if not raw_text:
        return {"quantitative_claims": QUANT_FALLBACK}

    try:
        prompt = QUANT_PROMPT.replace("{resume_text}", raw_text[:QUANT_MAX_CHARS])
        last_error: Exception | None = None
        for attempt in range(1, QUANT_LOCAL_MAX_RETRIES + 1):
            try:
                response = await _invoke_prompt(prompt)
                data = safe_parse_json(_response_text(response), QUANT_FALLBACK)
                data = _compute_quantitative_summary_fields(data)
                parsed = QuantitativeClaims.model_validate(data).model_dump()
                print(f"[QUANT] Claims found: {len(parsed.get('claims', []))}")
                return {"quantitative_claims": parsed}
            except Exception as e:
                last_error = e
                if not _is_rate_limited_error(e) or attempt >= QUANT_LOCAL_MAX_RETRIES:
                    raise
                retry_after = _extract_retry_after_seconds(e) or 2.0
                wait_for = max(2.0, retry_after) + (attempt - 1) * 1.5
                print(f"[QUANT] Rate limited (attempt {attempt}/{QUANT_LOCAL_MAX_RETRIES}); retrying in {wait_for:.2f}s")
                await asyncio.sleep(wait_for)
        if last_error:
            raise last_error
        raise RuntimeError("Quantitative mining failed without explicit error")
    except Exception as e:
        print(f"[QUANT] Failed: {e}")
        return {"quantitative_claims": QUANT_FALLBACK}


WRITING_FALLBACK = {
    "score": 0.6,
    "level": "good",
    "positive_signals": [],
    "red_flags": [],
    "global_modifier": 1.0,
}


async def writing_quality_node(state: CandidateState) -> dict:
    raw_text = state.get("raw_resume_text") or state.get("resume_text") or ""
    if not raw_text:
        return {"writing_quality": WRITING_FALLBACK}

    try:
        prompt = WRITING_PROMPT.replace("{resume_text}", raw_text[:WRITING_MAX_CHARS])
        response = await _invoke_prompt(prompt)
        data = safe_parse_json(_response_text(response), WRITING_FALLBACK)
        parsed = WritingQualityScore.model_validate(data).model_dump()
        print(
            f"[WRITING] Quality: {parsed.get('level')} "
            f"({float(parsed.get('score', 0.0)):.2f})"
        )
        return {"writing_quality": parsed}
    except Exception as e:
        print(f"[WRITING] Failed: {e}")
        return {"writing_quality": WRITING_FALLBACK}


CRITERION_SCORE_FALLBACK = {
    "score": 40,
    "one_line_reason": "Insufficient evidence to score accurately.",
    "key_evidence": [],
    "gap": "Unable to assess.",
}


def derive_profile_hint(parsed_claims: dict, depth_signals: dict) -> str:
    """
    Derives a one-liner profile type hint from already-computed parsed_claims
    and depth_signals. Pure Python — no LLM, no extra latency.
    """
    claims = parsed_claims if isinstance(parsed_claims, dict) else {}
    companies = claims.get("companies") or []
    skills_raw = claims.get("skills") or []
    skills = [str(s.get("name", "")).lower() for s in skills_raw if isinstance(s, dict)]
    titles = " ".join(str(c.get("title", "")).lower() for c in companies if isinstance(c, dict))

    is_backend = any(k in titles for k in ["backend", "java", "python", "spring", "api", "server"])
    is_frontend = any(k in titles for k in ["frontend", "react", "angular", "ui ", "ux", "web dev"])
    is_fullstack = any(k in titles for k in ["fullstack", "full stack", "full-stack"])
    is_devops = any(k in titles for k in ["devops", "platform", "infrastructure", "sre", "reliability"])
    is_mobile = any(k in titles for k in ["android", "ios", "mobile", "flutter", "react native"])

    ai_terms = ["gemini", "openai", "langchain", "langgraph", "llm", "ml", "machine learning",
                "huggingface", "transformers", "pytorch", "tensorflow", "sklearn"]
    ai_skills = [s for s in skills if any(k in s for k in ai_terms)]

    total_years = sum(
        float(c.get("duration_years") or 0)
        for c in companies
        if isinstance(c, dict)
    )

    specialisation = (
        "fullstack generalist" if is_fullstack
        else "backend specialist" if is_backend and not is_frontend
        else "frontend specialist" if is_frontend and not is_backend
        else "devops/platform engineer" if is_devops
        else "mobile engineer" if is_mobile
        else "software engineer"
    )

    ai_note = (
        f" with AI/ML exposure ({', '.join(ai_skills[:2])})"
        if ai_skills else ""
    )
    exp_note = (
        f"{total_years:.1f} yrs experience"
        if total_years > 0 else "early career"
    )

    return f"{specialisation}{ai_note}, {exp_note}"


def _extract_jd_criteria_for_scoring(state: CandidateState) -> list[dict]:
    jd_criteria = state.get("jd_criteria")
    if isinstance(jd_criteria, dict):
        criteria = jd_criteria.get("criteria")
        return criteria if isinstance(criteria, list) else []
    if isinstance(jd_criteria, list):
        return jd_criteria

    scores = state.get("scores")
    if isinstance(scores, dict):
        criteria = scores.get("jd_criteria")
        return criteria if isinstance(criteria, list) else []
    return []


def build_criterion_evidence(raw_resume_text: str, parsed_claims: dict) -> str:
    """
    Builds a structured evidence string for criterion scoring.
    Guarantees projects and work experience are always present
    even if they appear after the truncation boundary in raw text.
    """
    base = (raw_resume_text or "")[:1000]
    claims = parsed_claims if isinstance(parsed_claims, dict) else {}

    exp_section = "\n\nWORK EXPERIENCE:\n"
    for company in (claims.get("companies") or [])[:6]:
        if not isinstance(company, dict):
            continue
        exp_section += (
            f"- {company.get('title', 'Unknown')} at "
            f"{company.get('name', 'Unknown')} "
            f"({company.get('duration_years', '?')} years, "
            f"{company.get('start_date', '?')} to "
            f"{company.get('end_date', 'Present')})\n"
        )

    proj_section = "\n\nPROJECTS:\n"
    for proj in (claims.get("projects") or [])[:8]:
        if not isinstance(proj, dict):
            continue
        technologies = proj.get("technologies") or []
        if not isinstance(technologies, list):
            technologies = []
        techs = ", ".join(str(item).strip() for item in technologies if str(item).strip())
        proj_section += (
            f"- {proj.get('name', 'Unknown project')}: "
            f"{proj.get('description', '')} "
            f"[Technologies: {techs}]\n"
        )

    skills_section = "\n\nSKILLS:\n"
    skills = [
        s.get("name")
        for s in (claims.get("skills") or [])
        if isinstance(s, dict) and s.get("name")
    ]
    skills_section += ", ".join(str(skill).strip() for skill in skills[:30] if str(skill).strip())

    edu_section = "\n\nEDUCATION:\n"
    for edu in (claims.get("education") or [])[:2]:
        if not isinstance(edu, dict):
            continue
        edu_section += (
            f"- {edu.get('degree', 'Unknown')} from "
            f"{edu.get('institution', 'Unknown')} "
            f"({edu.get('graduation_year', '?')})\n"
        )

    return base + exp_section + proj_section + skills_section + edu_section


async def score_criterion_with_llm(
    criterion: str,
    resume_evidence: str,
    candidate_summary: str,
) -> dict:
    prompt = (
        CRITERION_SCORING_PROMPT
        .replace("{criterion}", criterion)
        .replace("{resume_evidence}", resume_evidence)
        .replace("{candidate_summary}", candidate_summary[:CRITERION_SUMMARY_MAX_CHARS])
    )

    try:
        async with CRITERION_SCORING_SEMAPHORE:
            response = await _invoke_prompt(prompt)
        data = safe_parse_json(_response_text(response), CRITERION_SCORE_FALLBACK)
    except Exception as e:
        print(f"[CRITERION_SCORE] Failed for '{criterion}': {e}")
        return dict(CRITERION_SCORE_FALLBACK)

    try:
        score = int(float(data.get("score", 40)))
    except (TypeError, ValueError):
        score = 40
    score = max(0, min(100, score))

    one_line_reason = str(data.get("one_line_reason") or "").strip() or CRITERION_SCORE_FALLBACK["one_line_reason"]
    key_evidence_raw = data.get("key_evidence", [])
    key_evidence = [str(item).strip() for item in key_evidence_raw if str(item).strip()] if isinstance(key_evidence_raw, list) else []
    gap_value = data.get("gap")
    gap = None if gap_value in (None, "", "null") else str(gap_value).strip()

    return {
        "score": score,
        "one_line_reason": one_line_reason,
        "key_evidence": key_evidence[:5],
        "gap": gap,
    }


async def criterion_scoring_node(state: CandidateState) -> dict:
    parsed_claims = state.get("parsed_claims") or {}
    raw_resume_text = state.get("raw_resume_text") or state.get("resume_text") or ""
    resume_evidence = build_criterion_evidence(raw_resume_text, parsed_claims)
    jd_criteria = _extract_jd_criteria_for_scoring(state)

    if not jd_criteria:
        try:
            job_id = state.get("job_id")
            tenant_id = state.get("tenant_id")
            if job_id and tenant_id:
                job_res = (
                    supabase.table("jobs")
                    .select("extracted_criteria")
                    .eq("id", job_id)
                    .eq("tenant_id", tenant_id)
                    .limit(1)
                    .execute()
                )
                if job_res.data and isinstance(job_res.data[0], dict):
                    extracted = job_res.data[0].get("extracted_criteria")
                    if isinstance(extracted, dict) and isinstance(extracted.get("criteria"), list):
                        jd_criteria = extracted.get("criteria", [])
        except Exception as e:
            print(f"[CRITERION_SCORE] Failed loading JD criteria from DB: {e}")

    technical_criteria = [
        criterion
        for criterion in jd_criteria
        if isinstance(criterion, dict) and str(criterion.get("type", "")).strip().lower() == "technical"
    ]
    if not technical_criteria:
        return {"criterion_llm_scores": {}}

    depth_signals_raw = state.get("depth_signals") or {}
    depth_per_skill = (
        depth_signals_raw.get("per_skill", {})
        if isinstance(depth_signals_raw, dict) else {}
    )

    # Derive archetype hint — pure Python, no LLM
    profile_hint = derive_profile_hint(
        parsed_claims=parsed_claims if isinstance(parsed_claims, dict) else {},
        depth_signals=depth_per_skill,
    )

    # Pull top 3 strongest depth signals for context
    ranked_strengths = sorted(
        [
            (skill, info.get("level", "surface"), info.get("evidence", ""))
            for skill, info in depth_per_skill.items()
            if isinstance(info, dict) and info.get("level") in ("expert", "practitioner")
        ],
        key=lambda x: {"expert": 2, "practitioner": 1}.get(x[1], 0),
        reverse=True,
    )[:3]
    strengths_text = "; ".join(
        f"{skill} ({level})" for skill, level, _ in ranked_strengths
    ) or "none identified yet"

    companies = parsed_claims.get("companies", []) if isinstance(parsed_claims, dict) else []
    company_names = [
        str(c.get("name", "")).strip()
        for c in companies[:3]
        if isinstance(c, dict) and str(c.get("name", "")).strip()
    ]

    candidate_summary = (
        f"Profile: {profile_hint}. "
        f"Top strengths: {strengths_text}. "
        f"Companies: {', '.join(company_names) or 'unknown'}."
    )
    print(f"[CRITERION_SCORE] candidate_summary='{candidate_summary}'")

    names: list[str] = []
    tasks = []
    for criterion in technical_criteria:
        criterion_name = str(criterion.get("name", "")).strip()
        if not criterion_name:
            continue
        names.append(criterion_name)
        tasks.append(
            score_criterion_with_llm(
                criterion=criterion_name,
                resume_evidence=resume_evidence,
                candidate_summary=candidate_summary,
            )
        )

    if not tasks:
        return {"criterion_llm_scores": {}}

    results = await asyncio.gather(*tasks, return_exceptions=True)
    criterion_llm_scores: dict[str, dict] = {}
    for name, result in zip(names, results):
        if isinstance(result, Exception):
            criterion_llm_scores[name] = {
                "score": 40,
                "one_line_reason": "Scoring unavailable.",
                "key_evidence": [],
                "gap": None,
            }
        else:
            criterion_llm_scores[name] = result

    print(f"[CRITERION_SCORE] Scored {len(criterion_llm_scores)} criteria")
    return {"criterion_llm_scores": criterion_llm_scores}
