import os
import json
import re
from datetime import datetime
from langchain_core.prompts import ChatPromptTemplate
from config.models import CHAIN_2_LLM, ainvoke_with_limit
from schemas.models import ResumeClaims


def get_chain_2_prompt() -> ChatPromptTemplate:
    prompt_version = os.environ.get("PROMPT_VERSION", "v1")
    prompt_path = os.path.join(os.path.dirname(__file__), "..", "prompts", prompt_version, "chain_2_resume_parsing.txt")
    
    with open(prompt_path, "r") as f:
        system_prompt = f.read()

    return ChatPromptTemplate.from_messages([
        ("system", system_prompt),
        ("human", "Here is the candidate's parsed resume in Markdown format:\n\n{resume_text}")
    ])

chain_2_structured_parser = get_chain_2_prompt() | CHAIN_2_LLM.with_structured_output(ResumeClaims)
chain_2_raw_parser = get_chain_2_prompt() | CHAIN_2_LLM
CHAIN_2_USE_STRUCTURED = os.environ.get("CHAIN_2_USE_STRUCTURED", "0").strip().lower() in {"1", "true", "yes"}


def _is_rate_limited_error(exc: Exception) -> bool:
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
                elif isinstance(text, dict):
                    nested = text.get("value") or text.get("content")
                    if isinstance(nested, str):
                        parts.append(nested)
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
        return json.loads(clean)
    except Exception:
        pass

    try:
        from json_repair import repair_json

        repaired = repair_json(clean)
        parsed = json.loads(repaired)
        return parsed if isinstance(parsed, dict) else {}
    except Exception:
        return {}


def _coerce_optional_float(value):
    if value is None:
        return None
    if isinstance(value, (int, float)):
        return float(value)
    if isinstance(value, str):
        text = value.strip().lower()
        if not text:
            return None
        # Handle forms like "3+ years", "~2.5", "4 yrs"
        match = re.search(r"-?\d+(?:\.\d+)?", text)
        if not match:
            return None
        try:
            return float(match.group(0))
        except Exception:
            return None
    return None


def _split_maybe_list_string(value: str) -> list[str]:
    text = (value or "").strip()
    if not text:
        return []

    # If model returned a JSON array as a string, parse it first.
    if text.startswith("[") and text.endswith("]"):
        try:
            parsed = json.loads(text)
            if isinstance(parsed, list):
                return [str(item).strip() for item in parsed if str(item).strip()]
        except Exception:
            pass

    normalized = text.replace("\r", "\n")
    normalized = re.sub(r"[•\t]", "\n", normalized)
    pieces = re.split(r"[\n,;|]+", normalized)
    return [piece.strip(" -").strip() for piece in pieces if piece.strip(" -").strip()]


def _coerce_list_field(value) -> list:
    if isinstance(value, list):
        return value
    if isinstance(value, dict):
        return [value]
    if isinstance(value, str):
        return _split_maybe_list_string(value)
    return []


def _extract_best_email(text: str) -> str:
    matches = re.findall(r"[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}", text or "", re.IGNORECASE)
    return matches[0] if matches else "unknown@example.local"


def _extract_best_linkedin_url(text: str) -> str | None:
    if not text:
        return None

    # Full URL first (most reliable)
    url_match = re.search(
        r"https?://(?:www\.)?linkedin\.com/in/[A-Za-z0-9_.-]+",
        text, re.IGNORECASE
    )
    if url_match:
        return url_match.group(0).rstrip(").,]}")

    # Without scheme
    bare_match = re.search(
        r"\blinkedin\.com/in/([A-Za-z0-9_.-]+)",
        text, re.IGNORECASE
    )
    if bare_match:
        return f"https://www.linkedin.com/in/{bare_match.group(1)}"

    return None


def _extract_best_github_url(text: str) -> str | None:
    if not text:
        return None

    url_match = re.search(r"https?://(?:www\.)?github\.com/[A-Za-z0-9_.-]+", text, re.IGNORECASE)
    if url_match:
        return url_match.group(0).rstrip(").,]}")

    username_match = re.search(r"\bgithub\.com/([A-Za-z0-9_.-]+)\b", text, re.IGNORECASE)
    if username_match:
        return f"https://github.com/{username_match.group(1)}"
    return None


def _extract_name_from_resume(text: str) -> str:
    for raw_line in (text or "").splitlines()[:10]:
        line = raw_line.strip()
        if not line:
            continue
        if "@" in line or line.lower().startswith(("phone", "email", "github", "linkedin", "http")):
            continue
        if len(line) > 80:
            continue
        return line
    return "Unknown Candidate"


def _heuristic_resume_claims_fallback(resume_text: str) -> dict:
    """
    Last-resort fallback when Chain 2 LLM completely fails.
    NOW extracts companies from date patterns in raw text.
    """
    text = resume_text or ""
    
    # ── LOUD WARNING ──────────────────────────────────────────
    print(
        "[CHAIN2] ⚠️  HEURISTIC FALLBACK TRIGGERED. "
        "Chain 2 LLM parsing failed completely. "
        "Companies and education may be incomplete. "
        f"Resume length: {len(text)} chars. "
        "Check PDF quality and token limits."
    )
    
    text_lower = text.lower()
    
    # Skills — existing code unchanged
    known_skills = [
        "python", "java", "javascript", "typescript", "c#", "c++", "go", "rust",
        "react", "angular", "node.js", "node", "asp.net", "dotnet", "sql", "mongodb",
        "postgresql", "aws", "azure", "docker", "kubernetes", "ci/cd", "git", "github",
        "microservices", "rest api", "graphql", "langchain", "llm", "rag",
    ]
    skills = []
    for skill in known_skills:
        if skill in text_lower:
            canonical = skill.upper() if skill in {"c#", "c++", "sql"} else skill.title()
            skills.append({
                "name": canonical,
                "claimed_years": None,
                "context": "Extracted from resume text"
            })

    # Companies — extract from date patterns near non-bullet lines
    companies = []
    lines = text.splitlines()
    year_range = re.compile(
        r'(\d{4})\s*[-–—]\s*(\d{4}|Present|Current|Now)',
        re.IGNORECASE
    )
    month_year = re.compile(
        r'(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*[\s.]+\d{4}',
        re.IGNORECASE
    )
    month_year_cap = re.compile(
        r'((?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+\d{4})',
        re.IGNORECASE
    )
    present_pat = re.compile(r'\b(present|current|now)\b', re.IGNORECASE)
    date_strip_pat = re.compile(
        r'\s*(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+\d{4}.*$|\s*\d{4}\s*[-–].*$',
        re.IGNORECASE
    )

    for i, line in enumerate(lines):
        stripped = line.strip()
        if not stripped or len(stripped) > 100:
            continue
        if stripped.startswith(('•', '-', '*', '#')):
            continue

        # Look for date nearby (same line or next 2 lines)
        context_text = ' '.join(lines[i:i+3])
        has_date = year_range.search(context_text) or month_year.search(context_text)
        if not has_date:
            continue

        # Skip if line itself is just a date
        if year_range.match(stripped) or month_year.match(stripped):
            continue

        # Extract start/end date strings from context
        date_matches = month_year_cap.findall(context_text)
        start_date = date_matches[0].strip() if date_matches else None
        if present_pat.search(context_text):
            end_date = "Present"
        elif len(date_matches) >= 2:
            end_date = date_matches[-1].strip()
        else:
            end_date = None

        # Try to extract title from next line (strip any trailing date text)
        title = "Unknown"
        if i + 1 < len(lines):
            next_line = lines[i + 1].strip()
            if (next_line and not next_line.startswith(('•', '-', '*', '#'))
                    and len(next_line) < 80 and len(next_line) > 2):
                title_candidate = date_strip_pat.sub('', next_line).strip()
                if title_candidate:
                    title = title_candidate[:60]

        # Compute duration as fallback when no month-year dates found
        duration_years = None
        match = year_range.search(context_text)
        if match:
            try:
                start_yr = int(match.group(1))
                end_raw = match.group(2)
                end_yr = datetime.now().year if end_raw.lower() in ('present', 'current', 'now') \
                    else int(end_raw)
                duration_years = round(float(end_yr - start_yr), 1)
            except Exception:
                pass

        companies.append({
            "name": stripped[:80],
            "title": title,
            "start_date": start_date,
            "end_date": end_date,
            "duration_years": duration_years,
        })

        if len(companies) >= 5:
            break

    # Education — existing regex code unchanged
    education = []
    for raw_line in text.splitlines():
        line = raw_line.strip()
        if not line:
            continue
        if re.search(r"\b(university|college|institute|school|academy)\b", line, re.IGNORECASE):
            education.append({
                "institution": line[:120],
                "degree": "Unknown",
                "graduation_year": None
            })
            if len(education) >= 2:
                break

    return {
        "name": _extract_name_from_resume(text),
        "email": _extract_best_email(text),
        "github_url": _extract_best_github_url(text),
        "linkedin_url": _extract_best_linkedin_url(text),
        "skills": skills[:30],
        "companies": companies,
        "projects": [],
        "education": education,
    }


def _normalize_resume_claims_payload(data: dict) -> dict:
    payload = dict(data or {})

    if "github_url" not in payload and payload.get("github") is not None:
        payload["github_url"] = payload.get("github")

    payload["name"] = str(payload.get("name") or "Unknown Candidate").strip() or "Unknown Candidate"
    payload["email"] = str(payload.get("email") or "unknown@example.local").strip() or "unknown@example.local"

    if payload.get("github_url") in ("", "null", "None"):
        payload["github_url"] = None

    if payload.get("linkedin_url") in ("", "null", "None"):
        payload["linkedin_url"] = None

    for key in ("skills", "companies", "projects", "education"):
        payload[key] = _coerce_list_field(payload.get(key))

    normalized_skills = []
    for raw_skill in payload.get("skills", []):
        if isinstance(raw_skill, str):
            name = raw_skill.strip()
            if name:
                normalized_skills.append(
                    {
                        "name": name,
                        "claimed_years": None,
                        "context": None,
                    }
                )
            continue
        if isinstance(raw_skill, dict):
            name = (
                raw_skill.get("name")
                or raw_skill.get("skill")
                or raw_skill.get("skill_name")
                or ""
            )
            name = str(name).strip()
            if not name:
                continue
            normalized_skills.append(
                {
                    "name": name,
                    "claimed_years": _coerce_optional_float(raw_skill.get("claimed_years")),
                    "context": raw_skill.get("context"),
                }
            )
    payload["skills"] = normalized_skills

    normalized_companies = []
    for raw_company in payload.get("companies", []):
        if isinstance(raw_company, str):
            name = raw_company.strip()
            if name:
                normalized_companies.append(
                    {
                        "name": name,
                        "title": "Unknown",
                        "start_date": None,
                        "end_date": None,
                        "duration_years": None,
                    }
                )
            continue
        if isinstance(raw_company, dict):
            name = str(raw_company.get("name") or raw_company.get("company") or "").strip()
            title = str(raw_company.get("title") or raw_company.get("role") or "Unknown").strip() or "Unknown"
            if not name:
                continue
            normalized_companies.append(
                {
                    "name": name,
                    "title": title,
                    "start_date": raw_company.get("start_date"),
                    "end_date": raw_company.get("end_date"),
                    "duration_years": _coerce_optional_float(raw_company.get("duration_years")),
                }
            )
    payload["companies"] = normalized_companies

    normalized_projects = []
    for raw_project in payload.get("projects", []):
        if isinstance(raw_project, str):
            name = raw_project.strip()
            if name:
                normalized_projects.append(
                    {
                        "name": name,
                        "description": "",
                        "technologies": [],
                    }
                )
            continue
        if isinstance(raw_project, dict):
            name = str(raw_project.get("name") or raw_project.get("project") or "").strip()
            description = str(raw_project.get("description") or "").strip()
            technologies = raw_project.get("technologies")
            if isinstance(technologies, str):
                technologies = [part.strip() for part in technologies.split(",") if part.strip()]
            if not isinstance(technologies, list):
                technologies = []
            technologies = [str(item).strip() for item in technologies if str(item).strip()]
            if not name:
                continue
            normalized_projects.append(
                {
                    "name": name,
                    "description": description,
                    "technologies": technologies,
                }
            )
    payload["projects"] = normalized_projects

    normalized_education = []
    for raw_edu in payload.get("education", []):
        if isinstance(raw_edu, str):
            institution = raw_edu.strip()
            if institution:
                normalized_education.append(
                    {
                        "institution": institution,
                        "degree": "Unknown",
                        "graduation_year": None,
                    }
                )
            continue
        if isinstance(raw_edu, dict):
            institution = str(raw_edu.get("institution") or raw_edu.get("school") or "").strip()
            degree = str(raw_edu.get("degree") or raw_edu.get("qualification") or "Unknown").strip() or "Unknown"
            if not institution:
                continue
            normalized_education.append(
                {
                    "institution": institution,
                    "degree": degree,
                    "graduation_year": raw_edu.get("graduation_year"),
                }
            )
    payload["education"] = normalized_education

    return payload


async def parse_resume_to_claims(resume_text: str) -> ResumeClaims:
    """
    Executes Chain 2: extracts all claims from a Markdown resume into structured ResumeClaims.
    """
    from datetime import datetime
    today_date = datetime.now().strftime("%B %d, %Y")

    structured_err: Exception | None = None
    if CHAIN_2_USE_STRUCTURED:
        try:
            result = await ainvoke_with_limit(chain_2_structured_parser, {"resume_text": resume_text, "today_date": today_date})
            if isinstance(result, ResumeClaims):
                return result
            if isinstance(result, dict):
                return ResumeClaims.model_validate(_normalize_resume_claims_payload(result))
        except Exception as structured_err:
            print(f"[CHAIN2] Structured output parse failed, falling back to raw JSON parse: {structured_err}")
            if _is_tpd_error(structured_err) or _is_rate_limited_error(structured_err):
                heuristic = _heuristic_resume_claims_fallback(resume_text)
                normalized = _normalize_resume_claims_payload(heuristic)
                print(
                    "[CHAIN2] Using heuristic fallback due to LLM quota/rate limit "
                    f"(skills={len(normalized.get('skills', []))}, companies={len(normalized.get('companies', []))}, "
                    f"projects={len(normalized.get('projects', []))}, education={len(normalized.get('education', []))})"
                )
                return ResumeClaims.model_validate(normalized)

    try:
        raw_response = await ainvoke_with_limit(chain_2_raw_parser, {"resume_text": resume_text, "today_date": today_date})
    except Exception as raw_err:
        if _is_tpd_error(raw_err) or _is_rate_limited_error(raw_err):
            heuristic = _heuristic_resume_claims_fallback(resume_text)
            normalized = _normalize_resume_claims_payload(heuristic)
            print(
                "[CHAIN2] Using heuristic fallback due to raw parse LLM quota/rate limit "
                f"(skills={len(normalized.get('skills', []))}, companies={len(normalized.get('companies', []))}, "
                f"projects={len(normalized.get('projects', []))}, education={len(normalized.get('education', []))})"
            )
            return ResumeClaims.model_validate(normalized)
        raise

    raw_text = _response_text(raw_response)
    parsed = _safe_parse_json(raw_text)
    normalized = _normalize_resume_claims_payload(parsed)

    if not any(normalized.get(key) for key in ("skills", "companies", "projects", "education")):
        heuristic = _heuristic_resume_claims_fallback(resume_text)
        normalized = _normalize_resume_claims_payload(heuristic)
        print(
            "[CHAIN2] Used heuristic fallback claims extraction "
            f"(skills={len(normalized.get('skills', []))}, companies={len(normalized.get('companies', []))}, "
            f"projects={len(normalized.get('projects', []))}, education={len(normalized.get('education', []))})"
        )
    elif normalized.get("skills") and not (
        normalized.get("companies") and normalized.get("education")
    ):
        # LLM returned skills but is missing companies and/or education.
        # Run heuristic and fill in only the missing fields — don't discard what the LLM got right.
        needs_rescue = not normalized.get("companies") or not normalized.get("education")
        if needs_rescue:
            heuristic = _heuristic_resume_claims_fallback(resume_text)
            heuristic_norm = _normalize_resume_claims_payload(heuristic)
            rescued = []
            if not normalized.get("companies") and heuristic_norm.get("companies"):
                normalized["companies"] = heuristic_norm["companies"]
                rescued.append(f"{len(heuristic_norm['companies'])} companies")
            if not normalized.get("education") and heuristic_norm.get("education"):
                normalized["education"] = heuristic_norm["education"]
                rescued.append(f"{len(heuristic_norm['education'])} education")
            if not normalized.get("projects") and heuristic_norm.get("projects"):
                normalized["projects"] = heuristic_norm["projects"]
                rescued.append(f"{len(heuristic_norm['projects'])} projects")
            if rescued:
                print(f"[CHAIN2] Partial rescue: heuristic filled in {', '.join(rescued)}")

    # Always extract LinkedIn via regex — more reliable than LLM for structured contact info
    heuristic_linkedin = _extract_best_linkedin_url(resume_text)
    if heuristic_linkedin:
        normalized["linkedin_url"] = heuristic_linkedin
    elif not normalized.get("linkedin_url"):
        normalized["linkedin_url"] = None

    print(
        "[CHAIN2] Parsed claims "
        f"(skills={len(normalized.get('skills', []))}, companies={len(normalized.get('companies', []))}, "
        f"projects={len(normalized.get('projects', []))}, education={len(normalized.get('education', []))})"
        f"{', linkedin=' + normalized['linkedin_url'] if normalized.get('linkedin_url') else ''}"
    )
    return ResumeClaims.model_validate(normalized)
