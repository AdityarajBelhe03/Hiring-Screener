from schemas.state import CandidateState
from chains.chain_2_resume import parse_resume_to_claims
from chains.chain_3a_reasoning import run_chain_3a
from chains.chain_3b_questions import generate_interview_questions
from schemas.models import CandidateResult, GitHubExtractionStatus, ScoringPath
import asyncio
import os
import re
import math
import time
import json
import ast
import unicodedata
from datetime import datetime

from services.embedding_client import EmbeddingClient
from services.github_client import GitHubClient
from services.reranker import get_best_rerank_score
from services.supabase_client import supabase

CLAIM_SEMANTIC_MATCH_THRESHOLD = 0.65
CLAIM_MATCH_THRESHOLD = 0.55
AI_CRITERIA_MATCH_THRESHOLD = 0.70
TECHNICAL_WEIGHT = 0.40   # text_only baseline
META_WEIGHT = 0.35         # boosted: experience/education/soft skills matter
HR_WEIGHT = 0.25           # boosted: career trajectory, company quality, seniority
UNKNOWN_TEXT_VALUES = {"", "unknown", "unclear", "n/a", "na"}

INVALID_MATCH_RULES = [
    {
        "criterion_keywords": ["ai-assisted", "cursor", "claude code", "antigravity"],
        "disallowed_claim_keywords": [
            "react",
            "react.js",
            "javascript",
            "node",
            "node.js",
            "css",
            "html",
            "rest api",
            "rest apis",
        ],
    },
    {
        "criterion_keywords": ["ai/ml integration", "llm", "rag", "agentic ai", "retrieval"],
        "disallowed_claim_keywords": ["rest api", "rest apis", "css", "html"],
    },
    {
        "criterion_keywords": ["github presence", "3+ projects", "projects on github"],
        "disallowed_claim_keywords": ["github actions", "oauth", "docker"],
    },
    {
        "criterion_keywords": ["automation", "workflow"],
        "disallowed_claim_keywords": ["rest api", "rest apis", "css", "html", "github actions", "ci/cd", "docker"],
    },
]


def normalize_text(value: str | None) -> str:
    return (value or "").strip().lower()


def normalize_criterion_name(name: str | None) -> str:
    text = unicodedata.normalize("NFKC", str(name or ""))
    for hyphen_char in ("\u2010", "\u2011", "\u2012", "\u2013", "\u2014", "\u2212"):
        text = text.replace(hyphen_char, "-")
    text = re.sub(r"\s+", " ", text)
    return text.strip().lower()


def compact_text(value, max_chars: int = 280) -> str:
    text = str(value or "").strip()
    if len(text) <= max_chars:
        return text
    return text[: max_chars - 3].rstrip() + "..."


def extract_company_achievements(company_name: str, raw_resume_text: str) -> str:
    """
    Extract bullet-level local context around a company mention in raw resume text.
    """
    company = str(company_name or "").strip()
    raw_text = str(raw_resume_text or "")
    if not company or not raw_text:
        return ""

    idx = raw_text.lower().find(company.lower())
    if idx == -1:
        return ""

    excerpt = raw_text[idx : idx + 500].strip()
    return excerpt[:400]


def get_match_threshold_for_criterion(criterion_text: str) -> float:
    criterion_lower = normalize_text(criterion_text)
    ai_markers = (
        "ai-assisted",
        "cursor",
        "claude code",
        "antigravity",
        "ai/ml",
        "llm",
        "rag",
        "agentic",
        "retrieval",
        "workflow automation",
    )
    if any(marker in criterion_lower for marker in ai_markers):
        return AI_CRITERIA_MATCH_THRESHOLD
    return CLAIM_MATCH_THRESHOLD


def is_github_presence_criterion(criterion_text: str) -> bool:
    criterion_lower = normalize_text(criterion_text)
    markers = (
        "github presence",
        "3+ production-grade projects",
        "production-grade projects on github",
        "projects on github",
    )
    return any(marker in criterion_lower for marker in markers)


def score_github_presence(github_signals: dict) -> tuple[float, str]:
    repos = github_signals.get("original_repos")
    commits_90d = github_signals.get("commits_last_90_days")
    account_age = github_signals.get("account_age_years")

    try:
        repos = int(repos or 0)
    except Exception:
        repos = 0
    try:
        commits_90d = int(commits_90d or 0)
    except Exception:
        commits_90d = 0
    try:
        account_age = float(account_age or 0.0)
    except Exception:
        account_age = 0.0

    if repos >= 5:
        base_score = 0.90
    elif repos >= 3:
        base_score = 0.75
    elif repos >= 1:
        base_score = 0.50
    else:
        base_score = 0.20

    if commits_90d >= 50:
        base_score = min(0.95, base_score + 0.05)
    elif commits_90d <= 1:
        base_score = max(0.20, base_score - 0.05)

    if account_age >= 3:
        base_score = min(0.95, base_score + 0.03)

    evidence = (
        f"GitHub presence scored from signals: original_repos={repos}, "
        f"commits_last_90_days={commits_90d}, account_age_years={account_age:.1f}."
    )
    return base_score, evidence


def is_blocklisted_match(criterion_text: str, claim_text: str | None) -> bool:
    criterion_lower = normalize_text(criterion_text)
    claim_lower = normalize_text(claim_text)
    if not criterion_lower or not claim_lower:
        return False

    for rule in INVALID_MATCH_RULES:
        criterion_keywords = rule.get("criterion_keywords", [])
        disallowed_claim_keywords = rule.get("disallowed_claim_keywords", [])
        if any(keyword in criterion_lower for keyword in criterion_keywords) and any(
            bad in claim_lower for bad in disallowed_claim_keywords
        ):
            return True
    return False

def clean_resume_text(text: str) -> str:
    """
    Cleans PDF extraction artifacts before sending to Chain 2.
    Removes icon font garbage characters that break LLM JSON output.
    """
    if not text:
        return text
    
    # Normalise unicode
    text = unicodedata.normalize("NFKC", text)
    
    # Remove common PDF icon font artifacts (FontAwesome, etc.)
    garbage_chars = [
        'ï', '§', 'ð', '¡', '\uf0b7', '\uf095', '\uf0e0',
        '\uf08c', '\uf09b', '\uf015', '\uf041', '\u200b',
        '\u200c', '\u200d', '\ufeff', '\u00ad'
    ]
    for char in garbage_chars:
        text = text.replace(char, ' ')
    
    # Remove lines that are purely symbols with no alphanumeric content
    lines = text.splitlines()
    cleaned = []
    for line in lines:
        stripped = line.strip()
        if not stripped:
            cleaned.append(line)
            continue
        # Keep line if it has at least 2 alphanumeric chars
        if len(re.sub(r'[^a-zA-Z0-9]', '', stripped)) >= 2:
            cleaned.append(line)
    
    # Collapse excessive whitespace
    text = '\n'.join(cleaned)
    text = re.sub(r' {4,}', '   ', text)
    
    return text


def smart_truncate_resume(text: str, max_chars: int = 12000) -> str:
    """
    Truncates long resumes while preserving all section headers.
    Prioritises Experience and Projects sections with larger budgets.
    """
    if len(text) <= max_chars:
        return text

    print(f"[CHAIN2] Resume {len(text)} chars — truncating to {max_chars}")

    # High-priority sections get 2x budget share
    priority_keywords = {
        'experience', 'work experience', 'employment history',
        'projects', 'key projects', 'personal projects', 'technical projects',
    }
    section_keywords = [
        'experience', 'work experience', 'employment history',
        'education', 'academic background',
        'skills', 'technical skills', 'core competencies',
        'projects', 'key projects', 'personal projects', 'technical projects',
        'summary', 'professional summary', 'objective',
        'certifications', 'achievements', 'leadership'
    ]

    lines = text.splitlines()
    sections = []  # list of (line_index, is_priority)

    for i, line in enumerate(lines):
        line_lower = line.strip().lower()
        is_header = (
            len(line.strip()) < 60
            and any(kw in line_lower for kw in section_keywords)
            and not line.strip().startswith(('•', '-', '*'))
        )
        if is_header:
            is_priority = any(kw in line_lower for kw in priority_keywords)
            sections.append((i, is_priority))

    if not sections:
        return text[:max_chars]

    # Always keep first 2000 chars (contact + summary)
    result = [text[:2000]]
    chars_budget = max_chars - 2000

    # Priority sections get 2 shares, normal sections get 1
    total_shares = sum(2 if pri else 1 for _, pri in sections)
    chars_per_share = chars_budget // max(total_shares, 1)

    for idx, is_priority in sections:
        start_char = sum(len(l) + 1 for l in lines[:idx])
        budget = chars_per_share * (2 if is_priority else 1)
        end_char = start_char + budget
        chunk = text[start_char:end_char]
        result.append(chunk)

    return '\n\n'.join(result)


async def parse_resume(state: CandidateState):
    """
    Node 1 (Inner Graph): Parses resume into claims.
    Assume state already contains `resume_text` (markdown extracted via pymupdf4llm by the router).
    """
    resume_text = state.get('resume_text')
    if not resume_text or not str(resume_text).strip():
        raise ValueError("No resume_text provided")

    # Clean and truncate before sending to LLM
    resume_text = clean_resume_text(resume_text)
    resume_text = smart_truncate_resume(resume_text, max_chars=12000)
    
    print(f"[CHAIN2] Resume text after cleaning: {len(resume_text)} chars")

    _work_history_in_text = bool(re.search(
        r'(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+\d{4}|\d{4}\s*[-–]\s*(\d{4}|present)',
        resume_text, re.IGNORECASE
    ))

    max_attempts = 3
    last_error = None
    last_partial_claims = None
    for attempt in range(1, max_attempts + 1):
        try:
            claims = await parse_resume_to_claims(resume_text)
            claims_dict = claims.model_dump()
            has_any = any(claims_dict.get(k) for k in ("skills", "companies", "projects", "education"))
            has_work_context = any(claims_dict.get(k) for k in ("companies", "projects", "education"))

            if not has_any:
                raise ValueError("Parsed resume returned no extractable claims")

            # If skills came back but no work history and the raw text has date patterns,
            # retry — the LLM output was likely truncated after the skills array.
            if not has_work_context and _work_history_in_text and attempt < max_attempts:
                last_partial_claims = claims_dict
                raise ValueError(f"Partial parse (skills only) — work history present in text — retrying")

            return {
                "parse_status": "parsed",
                "parsed_claims": claims_dict,
                "raw_resume_text": resume_text,
            }
        except Exception as e:
            last_error = e
            print(f"[CHAIN2] parse_resume attempt {attempt}/{max_attempts} failed: {e}")
            if attempt < max_attempts:
                await asyncio.sleep(2 ** (attempt - 1))

    # If we exhausted retries but have a partial result (skills), use it — better than crashing.
    if last_partial_claims:
        print(f"[CHAIN2] Using partial parse after {max_attempts} attempts (skills only): {last_error}")
        return {
            "parse_status": "parsed_partial",
            "parsed_claims": last_partial_claims,
            "raw_resume_text": resume_text,
        }

    raise RuntimeError(f"Chain 2 parsing failed after {max_attempts} attempts: {last_error}")


async def warmup_embeddings(state: CandidateState):
    """
    Warm up Gemini embedding model once per process to reduce first-call latency.
    """
    client = EmbeddingClient()
    warmed = await client.warmup_once()
    if not warmed:
        raise RuntimeError("Embedding warmup failed (empty vector). Check GEMINI_API_KEY/model availability.")
    return {}

async def github_enrichment(state: CandidateState):
    """
    Node 2A (Inner Graph): Fetches GitHub signals only when the URL is found in resume text.
    """
    extraction_status = state.get(
        "github_extraction_status",
        GitHubExtractionStatus.NOT_IN_RESUME.value,
    )

    if extraction_status == GitHubExtractionStatus.NOT_IN_RESUME.value:
        print("[GITHUB] Not in resume - skipping enrichment")
        return {
            "github_signals": {},
            "enrichment_status": "not_provided",
            "recent_readmes": [],
            "dependency_stack": [],
        }

    github_url = state.get("github_url")
    username = None

    print(f"[GITHUB] Running enrichment for: {github_url}")

    if not github_url:
        return {"enrichment_status": "failed", "github_signals": {}}

    clean_url = str(github_url).strip().rstrip("/")
    if "github.com/" in clean_url.lower():
        username = clean_url.lower().split("github.com/")[-1].split("/")[0]
    else:
        username = clean_url.split("/")[-1]

    if not username:
        return {"enrichment_status": "failed", "github_signals": {}}

    username = username.strip("@,.)\"'[]")
    if not username:
        return {"enrichment_status": "failed", "github_signals": {}}

    client = GitHubClient()
    signals = await client.extract_signals(username)
    if not signals:
        return {"enrichment_status": "failed", "github_signals": {}}

    if signals.get("original_repos", 0) == 0:
        return {"enrichment_status": "sparse", "github_signals": signals}

    return {"enrichment_status": "completed", "github_signals": signals}

async def embed_resume(state: CandidateState):
    """
    Node 2B (Inner Graph): Chunks parsed resume claims and gets Gemini embeddings.
    Runs in parallel with github_enrichment.
    """
    claims = state.get("parsed_claims")
    if not isinstance(claims, dict) or not claims:
        return {"embeddings": {"status": "skipped_no_claims"}}

    client = EmbeddingClient()
    
    chunks = []
    project_tech_index: list[tuple[str, str]] = []

    projects = claims.get("projects", [])
    if isinstance(projects, list):
        for project in projects:
            if not isinstance(project, dict):
                continue
            project_name = str(project.get("name") or "").strip()
            project_description = compact_text(project.get("description"), max_chars=180)
            if project_name and project_description:
                project_summary = f"{project_name}: {project_description}"
            else:
                project_summary = project_name or project_description
            if not project_summary:
                continue

            technologies = project.get("technologies", [])
            if not isinstance(technologies, list):
                technologies = []
            for tech in technologies:
                tech_name = normalize_text(str(tech))
                if not tech_name:
                    continue
                project_tech_index.append((tech_name, project_summary))
    # Create chunks from skills
    for skill in claims.get("skills", []):
        skill_name = (skill.get("name") or "").strip()
        if not skill_name:
            continue
        skill_lower = normalize_text(skill_name)
        related_projects: list[str] = []
        for tech_name, project_summary in project_tech_index:
            if not tech_name or not project_summary:
                continue
            if len(skill_lower) <= 2:
                is_match = skill_lower == tech_name
            else:
                is_match = (
                    skill_lower == tech_name
                    or skill_lower in tech_name
                    or tech_name in skill_lower
                )
            if not is_match:
                continue
            if project_summary not in related_projects:
                related_projects.append(project_summary)
            if len(related_projects) >= 2:
                break

        claimed_years = skill.get("claimed_years")
        skill_context = str(skill.get("context") or "").strip() or "Not specified"
        project_context = " | ".join(related_projects[:2]) if related_projects else "Not specified"
        chunks.append({
            "type": "skill",
            "claim": skill_name,
            "text": (
                f"Skill: {skill_name}. "
                f"Experience: {claimed_years if claimed_years is not None else 'unknown'} years. "
                f"Context: {skill_context}. "
                f"Projects: {project_context}"
            ),
        })
        
    # Create chunks from experience
    for exp in claims.get("companies", []):
        chunks.append({
            "type": "experience",
            "claim": exp.get("title"),
            "text": f"Role: {exp.get('title')} at {exp.get('name')}. Duration: {exp.get('duration_years', 'unknown')} years."
        })
        
    # Create chunks from projects
    for proj in claims.get("projects", []):
        techs = ", ".join(proj.get("technologies", []))
        chunks.append({
            "type": "project",
            "claim": proj.get("name"),
            "text": f"Project: {proj.get('name')}. Description: {proj.get('description')}. Technologies: {techs}"
        })

    embeddings_output = []
    
    for chunk in chunks:
        try:
            vector = await client.get_embedding(chunk["text"])
            embeddings_output.append({
                "chunk_type": chunk["type"],
                "claim": chunk.get("claim"),
                "chunk_text": chunk["text"],
                "embedding": vector
            })
        except Exception as e:
            # Depending on strictness, we might fail the whole pipeline or just log
            print(f"Skipping chunk due to embedding error: {e}")

    if not embeddings_output:
        raise RuntimeError("No resume embeddings were generated from parsed claims.")

    candidate_id = state.get("candidate_id")
    tenant_id = state.get("tenant_id")
    if not candidate_id or not tenant_id:
        raise ValueError("embed_resume missing candidate_id or tenant_id for DB persistence")

    embedding_rows = []
    for item in embeddings_output:
        vec = item.get("embedding")
        if not vec:
            continue
        embedding_rows.append({
            "candidate_id": candidate_id,
            "tenant_id": tenant_id,
            "chunk_type": item.get("chunk_type"),
            "chunk_text": item.get("chunk_text"),
            "embedding": vec
        })

    if not embedding_rows:
        raise RuntimeError("All generated embeddings were empty; cannot persist resume_embeddings.")

    try:
        supabase.table("resume_embeddings").insert(embedding_rows).execute()
        supabase.table("candidates").update({"embeddings_stored": True}).eq("id", candidate_id).execute()
    except Exception as e:
        raise RuntimeError(f"Failed to persist resume_embeddings for candidate_id={candidate_id}: {e}")

    return {"embeddings": {"status": "completed", "data": embeddings_output}}

def _coerce_claimed_years(value) -> float | None:
    try:
        if value is None:
            return None
        return float(value)
    except (TypeError, ValueError):
        return None


def _depth_validation_for_skill(
    skill_name: str,
    depth_signals: dict,
    github_present: bool = False,
) -> tuple[str, float, str]:
    skill_lower = skill_name.strip().lower()

    # Exact match first.
    depth = depth_signals.get(skill_lower, {})

    # Fuzzy fallback: containment + token overlap to handle LLM-normalized keys.
    if not depth:
        for key, val in depth_signals.items():
            if not isinstance(key, str) or not isinstance(val, dict):
                continue
            key_lower = key.strip().lower()
            if key_lower in skill_lower or skill_lower in key_lower:
                depth = val
                break

            tokens = [
                token for token in re.split(r"[^a-z0-9.+#]+", key_lower)
                if len(token) > 3
            ]
            if any(token in skill_lower for token in tokens):
                depth = val
                break

    level = str(depth.get("level", "not_mentioned")).lower() if depth else "not_mentioned"
    evidence = str(depth.get("evidence", "") or "")

    if level == "expert":
        return "SELF_REPORTED_STRONG", 1.1, evidence or "Expert-level evidence in resume."
    if level == "practitioner":
        return "SELF_REPORTED", 1.0, evidence or "Practitioner-level evidence in resume."
    if level == "surface":
        return "SELF_REPORTED_WEAK", 0.95, evidence or "Surface-level mention in resume."

    if github_present:
        return "UNVERIFIABLE", 0.8, "GitHub present but no evidence found for this skill."
    return "NEUTRAL", 1.0, "No GitHub provided - skill not penalised for missing verification."


async def cross_validate(state: CandidateState):
    """
    Node 3 (Inner Graph): Claim validation for both GitHub+Text and Text-only paths.
    """
    claims = state.get("parsed_claims")
    if not isinstance(claims, dict):
        raise ValueError("cross_validate received invalid parsed_claims; parse_resume must succeed before validation")

    github_signals = state.get("github_signals") or {}
    enrichment_status = state.get("enrichment_status", "not_provided")
    scoring_path = state.get("scoring_path", ScoringPath.TEXT_ONLY.value)
    consistency_report = state.get("consistency_report") or {}
    raw_depth = state.get("depth_signals") or {}

    per_skill = raw_depth.get("per_skill", {}) if isinstance(raw_depth, dict) else {}
    depth_signals = {
        str(k).strip().lower(): v for k, v in per_skill.items() if isinstance(v, dict)
    }

    validation_states = []
    language_profile = github_signals.get("language_profile", {}) if isinstance(github_signals, dict) else {}
    sbom_packages = github_signals.get("dependency_stack", []) if isinstance(github_signals, dict) else []
    sbom_lower = [str(pkg).lower() for pkg in sbom_packages]
    readmes = github_signals.get("recent_readmes", []) if isinstance(github_signals, dict) else []
    readme_corpus = "\n".join(readmes).lower() if isinstance(readmes, list) else ""
    flags = consistency_report.get("flags", []) if isinstance(consistency_report, dict) else []
    active_github_path = scoring_path == ScoringPath.GITHUB_AND_TEXT.value and enrichment_status == "completed"
    github_present = (
        enrichment_status in ("completed", "sparse")
        and isinstance(github_signals, dict)
        and bool(github_signals)
    )

    emb_client = EmbeddingClient()
    readme_chunk_embeddings = []
    if active_github_path and readme_corpus:
        readme_chunks = [readme_corpus[i:i + 500] for i in range(0, len(readme_corpus), 500)]
        chunk_tasks = [emb_client.get_embedding(chunk) for chunk in readme_chunks]
        chunk_results = await asyncio.gather(*chunk_tasks, return_exceptions=True)
        for emb in chunk_results:
            if isinstance(emb, Exception) or not emb:
                continue
            readme_chunk_embeddings.append(emb)

    skills = claims.get("skills", [])
    if not isinstance(skills, list):
        raise ValueError("cross_validate expected parsed_claims.skills to be a list")

    for skill in skills:
        if not isinstance(skill, dict):
            continue
        skill_name = (skill.get("name") or "").strip()
        if not skill_name:
            continue
        skill_lower = skill_name.lower()
        claimed_years = _coerce_claimed_years(skill.get("claimed_years"))

        if active_github_path:
            if skill_lower in language_profile:
                lang_data = language_profile[skill_lower]
                first_dt_raw = lang_data.get("first_repo_date")
                first_dt = (
                    datetime.fromisoformat(first_dt_raw.replace("Z", "+00:00"))
                    if isinstance(first_dt_raw, str)
                    else first_dt_raw
                )
                github_years = (
                    (datetime.now().astimezone() - first_dt.astimezone()).days / 365.0
                    if first_dt
                    else 0.0
                )
                if claimed_years and github_years < (claimed_years * 0.5):
                    state_val = "CONTRADICTED"
                    multiplier = 0.4
                    evidence = (
                        f"Claimed {claimed_years}yr {skill_name}. "
                        f"GitHub shows first {skill_name} commit {github_years:.1f} years ago."
                    )
                else:
                    state_val = "CONFIRMED"
                    multiplier = 1.2
                    evidence = (
                        f"Confirmed in language profile: {lang_data.get('repo_count', 0)} repos, "
                        f"first commit {github_years:.1f} years ago."
                    )
            elif skill_lower != "github" and (
                skill_lower in sbom_lower or (len(skill_lower) > 2 and any(skill_lower in pkg for pkg in sbom_lower if "github" not in pkg))
            ):
                state_val = "CONFIRMED"
                multiplier = 1.2
                evidence = "Found in dependency graph (SBOM)."
            else:
                readme_confirmed = False
                if len(skill_lower) <= 2:
                    readme_confirmed = bool(re.search(r"\b" + re.escape(skill_lower) + r"\b", readme_corpus))
                elif skill_lower and skill_lower in readme_corpus:
                    readme_confirmed = True

                if not readme_confirmed and readme_chunk_embeddings:
                    try:
                        skill_emb = await emb_client.get_embedding(skill_name)
                        if skill_emb:
                            best_sim = 0.0
                            for chunk_emb in readme_chunk_embeddings:
                                sim = cosine_similarity(skill_emb, chunk_emb)
                                if sim > best_sim:
                                    best_sim = sim
                            if best_sim > 0.75:
                                readme_confirmed = True
                    except Exception:
                        readme_confirmed = False

                if readme_confirmed:
                    state_val = "CONFIRMED"
                    multiplier = 1.2
                    evidence = "Mentioned in repository READMEs."
                else:
                    state_val, multiplier, evidence = _depth_validation_for_skill(
                        skill_name,
                        depth_signals,
                        github_present=True,
                    )
                    if not evidence:
                        evidence = "No GitHub evidence found."
        else:
            state_val, multiplier, evidence = _depth_validation_for_skill(
                skill_name,
                depth_signals,
                github_present=github_present,
            )

        for flag in flags:
            if not isinstance(flag, dict):
                continue
            affected = [
                str(item).strip().lower()
                for item in flag.get("affected_criteria", [])
                if isinstance(item, str)
            ]
            if skill_lower not in affected:
                continue
            severity = str(flag.get("severity", "LOW")).upper()
            penalty = flag.get("penalty")
            if not isinstance(penalty, (int, float)):
                penalty = 0.2 if severity == "HIGH" else 0.1 if severity == "MEDIUM" else 0.05
            multiplier = max(0.1, float(multiplier) - float(penalty))
            evidence += f" | Consistency flag ({severity}): {flag.get('description', 'Flagged inconsistency')}"

        validation_states.append(
            {
                "claim": skill_name,
                "state": state_val,
                "multiplier": multiplier,
                "evidence": evidence,
            }
        )

    return {"validation_states": {"skills": validation_states}}


def cosine_similarity(v1, v2):
    dot_product = sum(x * y for x, y in zip(v1, v2))
    mag1 = math.sqrt(sum(x * x for x in v1))
    mag2 = math.sqrt(sum(x * x for x in v2))
    if mag1 == 0 or mag2 == 0:
        return 0
    return dot_product / (mag1 * mag2)

def parse_embedding_vector(raw_value):
    """
    Supabase pgvector often returns vector columns as strings like '[0.1, ...]'.
    Normalize to list[float] for cosine similarity.
    """
    if isinstance(raw_value, list):
        try:
            return [float(x) for x in raw_value]
        except Exception:
            return []

    if isinstance(raw_value, str):
        text = raw_value.strip()
        if not text:
            return []
        parsed = None
        try:
            parsed = json.loads(text)
        except Exception:
            try:
                parsed = ast.literal_eval(text)
            except Exception:
                return []
        if isinstance(parsed, list):
            try:
                return [float(x) for x in parsed]
            except Exception:
                return []
    return []

def claim_in_text(claim: str, text: str) -> bool:
    if not claim or not text:
        return False
    claim_l = claim.lower().strip()
    text_l = text.lower()
    if not claim_l:
        return False

    # Avoid degenerate substring matches for short skills (e.g. 'C' in 'cloud').
    if len(claim_l) <= 2:
        return bool(re.search(r"\b" + re.escape(claim_l) + r"\b", text_l))

    return claim_l in text_l


def is_relevant_match(criterion_text: str, claim_text: str | None) -> bool:
    """
    Prevent nearest-neighbor false positives from being treated as true evidence matches.
    """
    criterion_lower = normalize_text(criterion_text)
    claim_lower = normalize_text(claim_text)
    if not criterion_lower or not claim_lower:
        return False

    stop_tokens = {"and", "the", "for", "with", "of", "in", "to", "a", "or"}
    criterion_tokens = {
        token
        for token in re.split(r"[^a-z0-9]+", criterion_lower)
        if token and token not in stop_tokens
    }
    claim_tokens = {
        token
        for token in re.split(r"[^a-z0-9]+", claim_lower)
        if token and token not in stop_tokens
    }

    overlap = criterion_tokens & claim_tokens
    if overlap:
        return True

    if claim_lower in criterion_lower or criterion_lower in claim_lower:
        return True

    return any(token in criterion_lower for token in claim_tokens if len(token) > 3)


def weighted_average(values: list[tuple[float, float]]) -> float:
    """
    Compute weighted average for (value, weight) pairs.
    Falls back to 0.0 when no valid items are present.
    """
    total_weight = 0.0
    weighted_sum = 0.0
    for value, weight in values:
        if value is None:
            continue
        w = weight if isinstance(weight, (int, float)) and weight > 0 else 1.0
        weighted_sum += float(value) * w
        total_weight += w
    if total_weight == 0:
        return 0.0
    return weighted_sum / total_weight


def normalize_hr_component(hr_modifier: float) -> float:
    """
    Convert HR modifier (0.80..1.15) into a 0..1 component for weighted aggregation.
    """
    return max(0.0, min(1.0, (hr_modifier - 0.80) / 0.35))


def compute_hr_modifier(hr_assessment: dict) -> float:
    """
    Compute HR multiplier using a bounded heuristic.
    """
    modifier = 1.0
    experience = hr_assessment.get("experience", {}) if isinstance(hr_assessment, dict) else {}
    education = hr_assessment.get("education", {}) if isinstance(hr_assessment, dict) else {}
    trajectory = hr_assessment.get("trajectory", {}) if isinstance(hr_assessment, dict) else {}

    if experience.get("seniority_progression") == "strong":
        modifier += 0.05
    if experience.get("recent_role_relevance") == "high":
        modifier += 0.03
    if experience.get("employment_gaps") == "significant":
        modifier -= 0.08

    if education.get("institution_tier") == "world-class":
        modifier += 0.03
    if education.get("relevance") == "low":
        modifier -= 0.02

    if trajectory.get("risk") == "overqualified":
        modifier -= 0.05
    if trajectory.get("risk") == "well-matched":
        modifier += 0.03

    return max(0.80, min(1.15, modifier))


def _safe_float(value) -> float | None:
    try:
        if value is None:
            return None
        return float(value)
    except (TypeError, ValueError):
        return None


MONTH_MAP = {
    'jan': 1, 'feb': 2, 'mar': 3, 'apr': 4, 'may': 5, 'jun': 6,
    'jul': 7, 'aug': 8, 'sep': 9, 'oct': 10, 'nov': 11, 'dec': 12,
    'january': 1, 'february': 2, 'march': 3, 'april': 4,
    'june': 6, 'july': 7, 'august': 8, 'september': 9,
    'october': 10, 'november': 11, 'december': 12,
}


def _parse_date_to_fractional_year(raw: str, fallback_current: bool = False) -> float | None:
    """Parse a date string like 'Jan 2024' or '2024' into a fractional year (e.g. 2024.0)."""
    raw = str(raw or "").strip().lower()
    if not raw:
        return None
    if raw in ('present', 'current', 'now'):
        now = datetime.now()
        return now.year + (now.month - 1) / 12.0 if fallback_current else None

    year_match = re.search(r'\d{4}', raw)
    if not year_match:
        return None
    year = int(year_match.group())

    # Try to extract month for precision
    for month_str, month_num in MONTH_MAP.items():
        if month_str in raw:
            return year + (month_num - 1) / 12.0

    return float(year)


_INTERNSHIP_TITLE_KEYWORDS = frozenset([
    "intern", "internship", "trainee", "apprentice",
    "co-op", "co op", "coop",
    "student developer", "student engineer", "student researcher",
    "teaching assistant", "research assistant", "lab assistant",
])


def _is_internship_entry(company: dict) -> bool:
    title = str(company.get("title") or "").lower().strip()
    return any(kw in title for kw in _INTERNSHIP_TITLE_KEYWORDS)


def compute_total_experience_years(companies: list[dict]) -> float:
    """
    Computes total professional experience as a non-overlapping timeline.
    Uses date intervals with month-level precision and merges overlapping periods.
    Excludes internships, trainee roles, and student positions.
    Includes full-time employment, freelancing, contract, and consulting work.
    """
    if not companies:
        return 0.0

    intervals = []

    for company in [c for c in companies if not _is_internship_entry(c)]:
        start_raw = company.get("start_date") or ""
        end_raw = company.get("end_date") or ""
        duration = company.get("duration_years")

        start_val = _parse_date_to_fractional_year(start_raw)

        # For end_date, treat "Present"/"Current"/"" as current date
        end_lower = str(end_raw).strip().lower()
        if end_lower in ('present', 'current', 'now', ''):
            now = datetime.now()
            end_val = now.year + (now.month - 1) / 12.0
        else:
            end_val = _parse_date_to_fractional_year(end_raw)

        if start_val and end_val and end_val > start_val:
            intervals.append((start_val, end_val))
        elif start_val and duration:
            dur_float = _safe_float(duration)
            if dur_float is not None and dur_float > 0:
                end_val = start_val + dur_float
                intervals.append((start_val, end_val))

    if not intervals:
        return round(sum(_safe_float(c.get("duration_years")) or 0 for c in companies if c.get("duration_years")), 1)

    intervals.sort(key=lambda x: x[0])
    merged = [intervals[0]]

    for start, end in intervals[1:]:
        last_start, last_end = merged[-1]
        if start <= last_end:
            merged[-1] = (last_start, max(last_end, end))
        else:
            merged.append((start, end))

    total = sum(end - start for start, end in merged)
    return round(float(total), 1)


def infer_hr_assessment_from_claims(parsed_claims: dict, job_title: str = "") -> dict:
    """
    Build a conservative HR assessment directly from parsed claims.
    Used as fallback when Chain 3A is unavailable or returns sparse HR output.
    """
    hr = default_hr_assessment()
    claims = parsed_claims if isinstance(parsed_claims, dict) else {}
    companies = claims.get("companies") if isinstance(claims.get("companies"), list) else []
    education = claims.get("education") if isinstance(claims.get("education"), list) else []

    total_years = compute_total_experience_years(companies)
    if total_years > 0:
        hr["experience"]["total_relevant_years"] = total_years

    role_titles = [
        normalize_text(company.get("title"))
        for company in companies
        if isinstance(company, dict) and normalize_text(company.get("title"))
    ]
    if any(title for title in role_titles if any(k in title for k in ("lead", "staff", "principal", "head", "senior"))):
        hr["experience"]["seniority_progression"] = "strong"
    elif role_titles:
        hr["experience"]["seniority_progression"] = "steady"

    recent_title = role_titles[0] if role_titles else ""
    job_title_tokens = [t for t in re.split(r"[^a-z0-9]+", normalize_text(job_title)) if len(t) > 2]
    if recent_title and job_title_tokens and any(token in recent_title for token in job_title_tokens):
        hr["experience"]["recent_role_relevance"] = "high"

    if education and isinstance(education[0], dict):
        edu0 = education[0]
        degree = (edu0.get("degree") or "").strip()
        institution = (edu0.get("institution") or "").strip()
        graduation_year = (edu0.get("graduation_year") or "").strip()
        if degree:
            hr["education"]["degree"] = degree
        if institution:
            hr["education"]["institution"] = institution
        if graduation_year:
            hr["education"]["graduation_year"] = graduation_year

        degree_l = normalize_text(degree)
        if any(k in degree_l for k in ("computer", "software", "engineering", "data", "ai", "machine learning")):
            hr["education"]["relevance"] = "high"
        elif degree_l:
            hr["education"]["relevance"] = "medium"

    if total_years > 0:
        hr["trajectory"]["risk"] = "well-matched" if total_years >= 1.0 else "underqualified"

    if hr["experience"]["recent_role_relevance"] == "high":
        hr["trajectory"]["direction"] = "toward-role"

    return hr


def _is_unknown_text(value) -> bool:
    if value is None:
        return True
    if isinstance(value, str):
        return value.strip().lower() in UNKNOWN_TEXT_VALUES
    return False


def _strip_null_chars(value):
    """
    Recursively remove NUL characters from strings.
    Postgres text/JSONB cannot store '\\u0000'.
    """
    if isinstance(value, str):
        return value.replace("\x00", "")
    if isinstance(value, list):
        return [_strip_null_chars(item) for item in value]
    if isinstance(value, tuple):
        return tuple(_strip_null_chars(item) for item in value)
    if isinstance(value, dict):
        cleaned = {}
        for key, item in value.items():
            clean_key = key.replace("\x00", "") if isinstance(key, str) else key
            cleaned[clean_key] = _strip_null_chars(item)
        return cleaned
    return value


def _ensure_candidate_row_for_scoring(
    candidate_id: str | None,
    job_id: str | None,
    tenant_id: str | None,
    parsed_claims: dict | None = None,
) -> bool:
    """
    Ensure the candidate row exists before writing scoring artifacts.
    This prevents FK failures on scoring_events when a candidate row is missing.
    """
    cid = str(candidate_id or "").strip()
    jid = str(job_id or "").strip()
    tid = str(tenant_id or "").strip()
    if not cid or not jid or not tid:
        return False

    try:
        existing = supabase.table("candidates").select("id").eq("id", cid).limit(1).execute()
        if existing.data:
            return True
    except Exception as e:
        print(f"[SCORE] Candidate existence check failed for {cid}: {e}")

    claims = parsed_claims if isinstance(parsed_claims, dict) else {}
    name = str(claims.get("name") or f"Candidate {cid[:8]}").strip() or f"Candidate {cid[:8]}"
    email = str(claims.get("email") or f"candidate-{cid[:8]}@example.local").strip() or f"candidate-{cid[:8]}@example.local"
    github_url = claims.get("github_url")

    row = _strip_null_chars(
        {
            "id": cid,
            "job_id": jid,
            "tenant_id": tid,
            "name": name,
            "email": email,
            "github_url": github_url,
            "parse_status": "processing",
            "enrichment_status": "processing",
            "embeddings_stored": False,
        }
    )
    try:
        supabase.table("candidates").insert(row).execute()
        print(f"[SCORE] Recreated missing candidate row for candidate_id={cid}")
        return True
    except Exception as e:
        print(f"[SCORE] Failed to recreate missing candidate row for {cid}: {e}")
        return False


def merge_hr_assessment_with_fallback(hr_assessment: dict | None, fallback_hr: dict) -> dict:
    if not isinstance(fallback_hr, dict):
        return default_hr_assessment()
    if not isinstance(hr_assessment, dict):
        return fallback_hr

    merged = {}
    sections = {"experience", "education", "location", "trajectory"}
    for section in sections:
        primary_section = hr_assessment.get(section, {})
        fallback_section = fallback_hr.get(section, {})
        if not isinstance(primary_section, dict):
            primary_section = {}
        if not isinstance(fallback_section, dict):
            fallback_section = {}

        section_values = dict(fallback_section)
        for key, primary_value in primary_section.items():
            if key == "total_relevant_years":
                pv = _safe_float(primary_value)
                if pv is not None and pv >= 0:
                    section_values[key] = pv
            elif not _is_unknown_text(primary_value):
                section_values[key] = primary_value
        merged[section] = section_values

    return merged


def build_jd_criteria_maps(extracted_criteria: dict | None, jd_embeddings: list[dict]) -> tuple[list[dict], dict]:
    """
    Return normalized jd_criteria list and a lowercase name->criterion map.
    """
    criteria_list = []
    if isinstance(extracted_criteria, dict):
        raw = extracted_criteria.get("criteria")
        if isinstance(raw, list):
            for item in raw:
                if not isinstance(item, dict):
                    continue
                name = (item.get("name") or "").strip()
                ctype = item.get("type")
                weight = item.get("weight", 1.0)
                if not name or ctype not in ("technical", "meta"):
                    continue
                if not isinstance(weight, (int, float)) or weight <= 0:
                    weight = 1.0
                criteria_list.append({"name": name, "type": ctype, "weight": float(weight)})

    # Backward-compatible fallback for older jobs without typed criteria.
    if not criteria_list:
        seen = set()
        for row in jd_embeddings:
            name = (row.get("criterion") or "").strip()
            if not name or name.lower() in seen:
                continue
            seen.add(name.lower())
            criteria_list.append({"name": name, "type": "technical", "weight": 1.0})

    criteria_map = {normalize_criterion_name(c["name"]): c for c in criteria_list}
    return criteria_list, criteria_map


def recommendation_rank(recommendation: str | None) -> int:
    ranks = {"Probe Before Deciding": 1, "Consider": 2, "Prioritise": 3}
    return ranks.get((recommendation or "").strip(), 1)


def derive_recommendation_floor(aggregate: float, hr_assessment: dict) -> str:
    experience = hr_assessment.get("experience", {}) if isinstance(hr_assessment, dict) else {}
    trajectory = hr_assessment.get("trajectory", {}) if isinstance(hr_assessment, dict) else {}
    employment_gaps = experience.get("employment_gaps")
    risk = trajectory.get("risk")

    if aggregate >= 0.72 and risk == "well-matched" and employment_gaps not in ("significant", None):
        return "Prioritise"
    if aggregate >= 0.65 and risk in ("well-matched", "overqualified") and employment_gaps != "significant":
        return "Consider"
    if aggregate >= 0.58 and employment_gaps in ("none", "minor"):
        return "Consider"
    return "Probe Before Deciding"

def _depth_lookup_from_state(state: CandidateState) -> dict:
    raw_depth = state.get("depth_signals") or {}
    per_skill = raw_depth.get("per_skill", {}) if isinstance(raw_depth, dict) else {}
    return {
        str(skill).strip().lower(): data
        for skill, data in per_skill.items()
        if isinstance(data, dict)
    }


def _get_depth_multiplier_for_criterion(
    criterion: str,
    matched_claim: str | None,
    depth_lookup: dict,
    scoring_path: str,
) -> float:
    target = (matched_claim or "").strip().lower()
    depth = depth_lookup.get(target) if target else None

    if not depth:
        criterion_lower = criterion.lower()
        for skill_name, skill_depth in depth_lookup.items():
            if claim_in_text(skill_name, criterion_lower):
                depth = skill_depth
                break

    if not isinstance(depth, dict):
        return 1.0

    key = "multiplier_github_path" if scoring_path == ScoringPath.GITHUB_AND_TEXT.value else "multiplier_text_path"
    try:
        return float(depth.get(key, 1.0))
    except (TypeError, ValueError):
        return 1.0


def _compute_quantitative_boost(criterion: str, quantitative_claims: dict) -> float:
    claims = quantitative_claims.get("claims", []) if isinstance(quantitative_claims, dict) else []
    if not isinstance(claims, list):
        return 0.0

    criterion_lower = criterion.lower()
    tokens = [token for token in re.split(r"[^a-z0-9]+", criterion_lower) if len(token) > 3]
    if not tokens:
        return 0.0

    best_boost = 0.0
    for claim in claims:
        if not isinstance(claim, dict):
            continue
        haystack = f"{claim.get('metric', '')} {claim.get('context', '')}".lower()
        if not any(token in haystack for token in tokens):
            continue
        try:
            boost = float(claim.get("boost", 0.0))
        except (TypeError, ValueError):
            boost = 0.0
        if abs(boost) > abs(best_boost):
            best_boost = boost

    return max(-0.10, min(0.10, best_boost))


def _compute_consistency_penalty(criterion: str, consistency_report: dict) -> float:
    flags = consistency_report.get("flags", []) if isinstance(consistency_report, dict) else []
    if not isinstance(flags, list):
        return 0.0

    criterion_lower = criterion.lower()
    penalty = 0.0
    for flag in flags:
        if not isinstance(flag, dict):
            continue
        affected = flag.get("affected_criteria", [])
        if not isinstance(affected, list):
            continue
        affected_lower = [str(item).strip().lower() for item in affected if isinstance(item, str)]
        if not affected_lower:
            continue
        if not any(claim_in_text(item, criterion_lower) or claim_in_text(criterion_lower, item) for item in affected_lower):
            continue
        raw_penalty = flag.get("penalty")
        if not isinstance(raw_penalty, (int, float)):
            severity = str(flag.get("severity", "LOW")).upper()
            raw_penalty = 0.2 if severity == "HIGH" else 0.1 if severity == "MEDIUM" else 0.05
        penalty += float(raw_penalty)
    return max(0.0, min(0.30, penalty))


def _compute_github_signal(criterion: str, validation_state: str, github_signals: dict) -> float:
    if is_github_presence_criterion(criterion):
        return score_github_presence(github_signals if isinstance(github_signals, dict) else {})[0]

    state_base = {
        "CONFIRMED": 0.90,
        "CONTRADICTED": 0.20,
        "SELF_REPORTED_STRONG": 0.65,
        "SELF_REPORTED": 0.55,
        "SELF_REPORTED_WEAK": 0.45,
        "NEUTRAL": 0.50,
        "UNVERIFIABLE": 0.40,
    }
    signal = state_base.get((validation_state or "").strip(), 0.50)
    commits = int((github_signals or {}).get("commits_last_90_days", 0) or 0) if isinstance(github_signals, dict) else 0
    repos = int((github_signals or {}).get("original_repos", 0) or 0) if isinstance(github_signals, dict) else 0
    if commits >= 50:
        signal += 0.05
    elif commits <= 1:
        signal -= 0.05
    if repos >= 3:
        signal += 0.03
    return max(0.0, min(1.0, signal))


async def score_candidate(state: CandidateState):
    """
    Node 4 (Inner Graph): Scores technical criteria with bi-encoder cosine + cross-encoder reranker,
    then applies validation/depth/consistency/quantitative adjustments.
    """
    candidate_id = state.get("candidate_id")
    job_id = state.get("job_id")
    tenant_id = state.get("tenant_id")
    parsed_claims = state.get("parsed_claims") or {}
    validation_states = state.get("validation_states", {}).get("skills", [])
    resume_embeddings_data = state.get("embeddings", {}).get("data", [])
    github_signals = state.get("github_signals") or {}
    depth_lookup = _depth_lookup_from_state(state)
    quantitative_claims = state.get("quantitative_claims") or {}
    consistency_report = state.get("consistency_report") or {}
    scoring_path = state.get("scoring_path", ScoringPath.TEXT_ONLY.value)
    criterion_llm_scores_raw = state.get("criterion_llm_scores") or {}

    if not isinstance(validation_states, list):
        raise ValueError("score_candidate expected validation_states.skills to be a list")
    if not isinstance(resume_embeddings_data, list):
        raise ValueError("score_candidate expected embeddings.data to be a list")

    _ensure_candidate_row_for_scoring(
        candidate_id=candidate_id,
        job_id=job_id,
        tenant_id=tenant_id,
        parsed_claims=parsed_claims if isinstance(parsed_claims, dict) else {},
    )

    jd_embeddings = None
    try:
        jd_res = (
            supabase.table("jd_embeddings")
            .select("*")
            .eq("job_id", job_id)
            .eq("tenant_id", tenant_id)
            .execute()
        )
        jd_embeddings = jd_res.data
    except Exception as e:
        raise RuntimeError(f"Failed to fetch jd_embeddings for job_id={job_id}: {e}")

    if not jd_embeddings:
        raise RuntimeError(
            f"No jd_embeddings found for job_id={job_id}. "
            "Create/recreate the job via POST /jobs first so technical JD criteria embeddings are stored."
        )

    job_row = None
    try:
        job_res = (
            supabase.table("jobs")
            .select("title, extracted_criteria")
            .eq("id", job_id)
            .eq("tenant_id", tenant_id)
            .limit(1)
            .execute()
        )
        if job_res.data:
            job_row = job_res.data[0]
    except Exception as e:
        raise RuntimeError(f"Failed to fetch job metadata for scoring, job_id={job_id}: {e}")

    criteria_list, criteria_map = build_jd_criteria_maps(
        job_row.get("extracted_criteria") if isinstance(job_row, dict) else None,
        jd_embeddings,
    )

    validation_by_claim = {}
    for val in validation_states:
        claim = (val.get("claim") or "").strip()
        if claim:
            validation_by_claim[claim.lower()] = val

    emb_client = EmbeddingClient()
    claim_vectors = {}
    for claim_text in validation_by_claim.keys():
        if len(claim_text.strip()) <= 1:
            continue
        try:
            vec = await emb_client.get_embedding(claim_text)
            if vec:
                claim_vectors[claim_text] = vec
        except Exception:
            continue

    technical_scores = []
    technical_weighted_values = []
    criterion_llm_scores: dict[str, dict] = {}
    if isinstance(criterion_llm_scores_raw, dict):
        for key, value in criterion_llm_scores_raw.items():
            if not isinstance(value, dict):
                continue
            name = str(key or "").strip()
            if not name:
                continue
            criterion_llm_scores[name] = value
            criterion_llm_scores[normalize_criterion_name(name)] = value

    resume_chunks = [
        str(chunk.get("chunk_text") or "").strip()
        for chunk in resume_embeddings_data
        if isinstance(chunk, dict) and str(chunk.get("chunk_text") or "").strip()
    ]

    for jd_req in jd_embeddings:
        req_text = (jd_req.get("criterion") or "").strip()
        if not req_text:
            continue

        criterion_meta = criteria_map.get(
            normalize_criterion_name(req_text), {"name": req_text, "type": "technical", "weight": 1.0}
        )
        criterion_type = criterion_meta.get("type", "technical")
        weight = criterion_meta.get("weight", 1.0)
        if criterion_type != "technical":
            continue

        req_vector = parse_embedding_vector(jd_req.get("embedding", []))
        match_threshold = get_match_threshold_for_criterion(req_text)
        cosine_score = 0.0
        best_chunk_text = ""
        best_chunk_claim = None

        if req_vector and resume_embeddings_data:
            for res_chunk in resume_embeddings_data:
                res_vector = parse_embedding_vector(res_chunk.get("embedding", []))
                if res_vector and len(req_vector) == len(res_vector):
                    sim = cosine_similarity(req_vector, res_vector)
                    if sim > cosine_score:
                        cosine_score = sim
                        best_chunk_text = res_chunk.get("chunk_text", "")
                        best_chunk_claim = (res_chunk.get("claim") or "").strip() or None

        rerank_score = cosine_score
        if resume_chunks:
            try:
                rerank_score = await get_best_rerank_score(req_text, resume_chunks, top_k=5)
            except Exception:
                rerank_score = cosine_score

        matched_val = None
        if best_chunk_claim:
            matched_val = validation_by_claim.get(best_chunk_claim.lower())

        if not matched_val:
            req_lower = req_text.lower()
            for claim_lower, val in validation_by_claim.items():
                if claim_in_text(claim_lower, req_lower) or claim_in_text(claim_lower, best_chunk_text):
                    matched_val = val
                    break

        if not matched_val and req_vector and claim_vectors:
            best_claim = None
            best_claim_sim = 0.0
            for claim_lower, claim_vec in claim_vectors.items():
                if len(claim_lower.strip()) <= 1:
                    continue
                if len(req_vector) != len(claim_vec):
                    continue
                sim = cosine_similarity(req_vector, claim_vec)
                if sim > best_claim_sim:
                    best_claim_sim = sim
                    best_claim = claim_lower
            if best_claim and best_claim_sim >= CLAIM_SEMANTIC_MATCH_THRESHOLD:
                matched_val = validation_by_claim.get(best_claim)

        blocked_match = False
        irrelevant_match = False
        if matched_val and is_blocklisted_match(req_text, matched_val.get("claim")):
            blocked_match = True
            matched_val = None

        if cosine_score < match_threshold:
            matched_val = None

        if matched_val and not is_relevant_match(req_text, matched_val.get("claim")):
            irrelevant_match = True
            matched_val = None

        if matched_val:
            multiplier = matched_val.get("multiplier", 1.0)
            validation_state = matched_val.get("state", "UNVERIFIED")
            matched_claim = matched_val.get("claim")
        else:
            multiplier = 1.0
            matched_claim = None
            if blocked_match or irrelevant_match:
                validation_state = "NEUTRAL"
            else:
                validation_state = "UNVERIFIED"

        if matched_val:
            evidence = (
                f"Resume context cosine score: {cosine_score:.2f}. "
                f"Matched validated claim '{matched_claim}' -> {matched_val['state']} x{multiplier}. "
                f"{matched_val['evidence']}"
            )
        else:
            if blocked_match:
                mismatch_reason = "Potential claim match discarded by guardrail as irrelevant to criterion."
            elif irrelevant_match:
                mismatch_reason = "Potential semantic nearest-neighbor discarded as unrelated to criterion."
            else:
                mismatch_reason = f"No strong claim match (threshold {match_threshold:.2f}); neutral multiplier applied."
            evidence = (
                f"Resume context cosine score: {cosine_score:.2f}. "
                f"{mismatch_reason}"
            )

        github_signal = _compute_github_signal(req_text, validation_state, github_signals)
        if scoring_path == ScoringPath.GITHUB_AND_TEXT.value:
            base_score = (
                cosine_score * 0.30
                + rerank_score * 0.50
                + github_signal * 0.20
            )
        else:
            base_score = (
                cosine_score * 0.40
                + rerank_score * 0.60
            )

        depth_multiplier = _get_depth_multiplier_for_criterion(
            req_text,
            matched_claim,
            depth_lookup,
            scoring_path,
        )
        quantitative_boost = _compute_quantitative_boost(req_text, quantitative_claims)
        consistency_penalty = _compute_consistency_penalty(req_text, consistency_report)

        adjusted_score = (
            base_score * multiplier * depth_multiplier
            - consistency_penalty
            + quantitative_boost
        )

        llm_criterion = criterion_llm_scores.get(req_text) or criterion_llm_scores.get(normalize_criterion_name(req_text))
        llm_explanation = None
        key_evidence = []
        llm_gap = None
        llm_weight = None
        pipeline_weight = None
        if isinstance(llm_criterion, dict):
            try:
                llm_base = max(0.0, min(1.0, float(llm_criterion.get("score", 40)) / 100.0))
            except (TypeError, ValueError):
                llm_base = 0.40
            llm_explanation_raw = llm_criterion.get("one_line_reason")
            if llm_explanation_raw is not None:
                llm_explanation = str(llm_explanation_raw).strip() or None

            key_evidence_raw = llm_criterion.get("key_evidence", [])
            if isinstance(key_evidence_raw, list):
                key_evidence = [str(item).strip() for item in key_evidence_raw if str(item).strip()][:5]

            gap_raw = llm_criterion.get("gap")
            if gap_raw not in (None, "", "null"):
                llm_gap = str(gap_raw).strip() or None

            has_evidence = len(key_evidence) > 0
            has_no_gap = llm_gap is None or llm_gap.lower() in {"none", "n/a", "na"}
            if has_evidence and has_no_gap:
                llm_weight = 0.75
                pipeline_weight = 0.25
            elif has_evidence:
                llm_weight = 0.60
                pipeline_weight = 0.40
            else:
                llm_weight = 0.35
                pipeline_weight = 0.65

            adjusted_score = (adjusted_score * pipeline_weight) + (llm_base * llm_weight)

        adjusted_score = max(0.0, min(1.0, adjusted_score))
        technical_weighted_values.append((adjusted_score, weight))
        technical_scores.append(
            {
                "criterion": req_text,
                "criterion_type": "technical",
                "weight": weight,
                "matched_claim": matched_claim,
                "validation_state": validation_state,
                "base_score": base_score,
                "multiplier": multiplier,
                "depth_multiplier": depth_multiplier,
                "quantitative_boost": quantitative_boost,
                "consistency_penalty": consistency_penalty,
                "adjusted_score": adjusted_score,
                "llm_explanation": llm_explanation,
                "key_evidence": key_evidence,
                "gap": llm_gap,
                "pending_chain3a": False,
                "evidence": (
                    f"{evidence} | rerank={rerank_score:.2f}"
                    f" | depth_mult={depth_multiplier:.2f}"
                    f" | consistency_pen={consistency_penalty:.2f}"
                    f" | quant_boost={quantitative_boost:.2f}"
                    + (
                        f" | llm_blend=pipeline:{pipeline_weight:.2f},llm:{llm_weight:.2f}"
                        if pipeline_weight is not None and llm_weight is not None
                        else ""
                    )
                    + (f" | llm_reason={llm_explanation}" if llm_explanation else "")
                ),
            }
        )

    technical_component = weighted_average(technical_weighted_values)

    meta_pending = []
    for criterion in criteria_list:
        if criterion.get("type") != "meta":
            continue
        meta_pending.append(
            {
                "criterion": criterion["name"],
                "criterion_type": "meta",
                "weight": criterion.get("weight", 1.0),
                "matched_claim": None,
                "validation_state": None,
                "base_score": None,
                "multiplier": None,
                "adjusted_score": None,
                "pending_chain3a": True,
                "evidence": "Meta criterion pending Chain 3A assessment.",
            }
        )

    provisional_scores = {
        "aggregate": technical_component,
        "technical_component": technical_component,
        "meta_component": None,
        "hr_modifier": None,
        "technical_criteria": technical_scores,
        "meta_criteria": meta_pending,
        "jd_criteria": criteria_list,
        "job_title": (job_row.get("title") if isinstance(job_row, dict) else None) or "",
        "scoring_path": scoring_path,
    }

    events = []
    for pk in technical_scores:
        events.append(
            _strip_null_chars(
                {
                    "candidate_id": candidate_id,
                    "tenant_id": tenant_id,
                    "criterion": pk["criterion"],
                    "claim_text": pk.get("matched_claim"),
                    "evidence_text": pk["evidence"],
                    "validation_state": pk.get("validation_state") or "UNVERIFIED",
                    "base_score": pk["base_score"],
                    "multiplier": pk["multiplier"],
                    "adjusted_score": pk["adjusted_score"],
                    "embedding_source": "resume_chunk",
                }
            )
        )

    if events:
        try:
            supabase.table("scoring_events").insert(events).execute()
        except Exception as e:
            # scoring_events is diagnostic/audit data — do not fail core candidate scoring.
            print(f"[SCORE] Non-blocking scoring_events write failed for candidate_id={candidate_id}: {e}")

    update_payload = _strip_null_chars(
        {
            "aggregate_score": technical_component,
            "scores": provisional_scores,
        }
    )
    try:
        update_res = supabase.table("candidates").update(update_payload).eq("id", candidate_id).execute()
    except Exception as e:
        raise RuntimeError(f"Failed to persist technical scoring for candidate_id={candidate_id}: {e}")

    if not (update_res.data or []):
        # Recover once if row disappeared between checks.
        _ensure_candidate_row_for_scoring(
            candidate_id=candidate_id,
            job_id=job_id,
            tenant_id=tenant_id,
            parsed_claims=parsed_claims if isinstance(parsed_claims, dict) else {},
        )
        try:
            retry_res = supabase.table("candidates").update(update_payload).eq("id", candidate_id).execute()
        except Exception as e:
            raise RuntimeError(f"Failed to persist technical scoring for candidate_id={candidate_id}: {e}")
        if not (retry_res.data or []):
            raise RuntimeError(
                f"Failed to persist technical scoring for candidate_id={candidate_id}: candidate row missing"
            )

    return {"scores": provisional_scores, "per_criterion_scores": technical_scores + meta_pending}


def default_hr_assessment() -> dict:
    return {
        "experience": {
            "total_relevant_years": 0.0,
            "company_quality": "mixed",
            "seniority_progression": "steady",
            "employment_gaps": "none",
            "recent_role_relevance": "medium",
        },
        "education": {
            "degree": "Unknown",
            "institution": "Unknown",
            "institution_tier": "unknown",
            "relevance": "medium",
            "graduation_year": "Unknown",
        },
        "location": {
            "candidate_location": None,
            "location_flag": "unknown",
        },
        "trajectory": {
            "direction": "lateral",
            "risk": "unclear",
        },
    }


async def run_chain_3a_node(state: CandidateState):
    """
    Node 5: Chain 3A meta scoring + HR assessment + qualitative reasoning.
    """
    scores = state.get("scores") or {}
    parsed_claims = state.get("parsed_claims") or {}
    github_signals = state.get("github_signals") or {}
    validation_states = state.get("validation_states", {}).get("skills", [])
    job_id = state.get("job_id")
    tenant_id = state.get("tenant_id")
    candidate_id = state.get("candidate_id")

    if not isinstance(scores, dict):
        raise ValueError("run_chain_3a_node expected state.scores to be a dict")

    jd_criteria = scores.get("jd_criteria") or []
    job_title = scores.get("job_title") or ""
    meta_criteria = [
        c.get("name")
        for c in jd_criteria
        if isinstance(c, dict) and c.get("type") == "meta" and (c.get("name") or "").strip()
    ]

    candidate_name = ""
    if isinstance(parsed_claims, dict):
        candidate_name = (parsed_claims.get("name") or "").strip()

    try:
        cand_res = (
            supabase.table("candidates")
            .select("name")
            .eq("id", candidate_id)
            .eq("tenant_id", tenant_id)
            .limit(1)
            .execute()
        )
        if not candidate_name and cand_res.data:
            candidate_name = (cand_res.data[0].get("name") or "").strip()
    except Exception:
        pass

    try:
        job_res = (
            supabase.table("jobs")
            .select("title, extracted_criteria")
            .eq("id", job_id)
            .eq("tenant_id", tenant_id)
            .limit(1)
            .execute()
        )
        if job_res.data:
            row = job_res.data[0]
            if not job_title:
                job_title = row.get("title") or ""
            if not jd_criteria and isinstance(row.get("extracted_criteria"), dict):
                jd_criteria = row["extracted_criteria"].get("criteria", [])
                meta_criteria = [
                    c.get("name")
                    for c in jd_criteria
                    if isinstance(c, dict) and c.get("type") == "meta" and (c.get("name") or "").strip()
                ]
    except Exception:
        pass

    pool_summary = []
    try:
        pool_res = (
            supabase.table("candidates")
            .select("name, aggregate_score")
            .eq("job_id", job_id)
            .eq("tenant_id", tenant_id)
            .order("aggregate_score", desc=True)
            .limit(25)
            .execute()
        )
        pool_summary = pool_res.data or []
    except Exception:
        pool_summary = []

    safe_claims = parsed_claims if isinstance(parsed_claims, dict) else {}
    safe_claims.setdefault("name", candidate_name or "Unknown Candidate")
    safe_claims.setdefault("email", "unknown@example.local")
    safe_claims.setdefault("github_url", state.get("github_url"))
    safe_claims.setdefault("skills", [])
    safe_claims.setdefault("companies", [])
    safe_claims.setdefault("projects", [])
    safe_claims.setdefault("education", [])
    raw_text = state.get("raw_resume_text") or state.get("resume_text") or ""

    slim_skills = []
    for skill in safe_claims.get("skills", [])[:15]:
        if not isinstance(skill, dict):
            continue
        slim_skills.append(
            {
                "name": skill.get("name"),
                "context": compact_text(skill.get("context"), max_chars=180),
                "claimed_years": skill.get("claimed_years"),
            }
        )

    slim_companies = []
    for company in safe_claims.get("companies", [])[:8]:
        if not isinstance(company, dict):
            continue
        company_name = company.get("name", "")
        slim_companies.append(
            {
                "name": company_name,
                "title": company.get("title"),
                "duration_years": company.get("duration_years"),
                "start_date": company.get("start_date"),
                "end_date": company.get("end_date"),
                "achievements": extract_company_achievements(company_name, raw_text),
            }
        )

    slim_projects = []
    for project in safe_claims.get("projects", [])[:8]:
        if not isinstance(project, dict):
            continue
        techs = project.get("technologies", [])
        if not isinstance(techs, list):
            techs = []
        slim_projects.append(
            {
                "name": project.get("name"),
                "description": compact_text(project.get("description"), max_chars=320),
                "technologies": techs[:12],
            }
        )

    slim_education = []
    for edu in safe_claims.get("education", [])[:3]:
        if not isinstance(edu, dict):
            continue
        slim_education.append(
            {
                "institution": edu.get("institution"),
                "degree": edu.get("degree"),
                "graduation_year": edu.get("graduation_year"),
            }
        )

    github_data = github_signals if isinstance(github_signals, dict) else {}
    github_summary = {
        "account_age_years": _safe_float(github_data.get("account_age_years")),
        "original_repos": github_data.get("original_repos"),
        "top_languages": github_data.get("top_languages", [])[:5]
        if isinstance(github_data.get("top_languages"), list)
        else [],
        "commits_last_90_days": github_data.get("commits_last_90_days"),
        "prs_merged_total": github_data.get("prs_merged_total"),
        "stars_best_repo": github_data.get("stars_best_repo"),
    }

    confirmed_skills = []
    unverifiable_skills = []
    contradicted_skills = []
    for item in validation_states if isinstance(validation_states, list) else []:
        if not isinstance(item, dict):
            continue
        claim = item.get("claim")
        state_name = item.get("state")
        if not claim:
            continue
        if state_name == "CONFIRMED":
            confirmed_skills.append(claim)
        elif state_name == "UNVERIFIABLE":
            unverifiable_skills.append(claim)
        elif state_name == "CONTRADICTED":
            contradicted_skills.append(claim)

    technical_scores_summary = []
    for item in scores.get("technical_criteria", []):
        if not isinstance(item, dict):
            continue
        technical_scores_summary.append(
            {
                "criterion": item.get("criterion"),
                "adjusted_score": round(float(item.get("adjusted_score", 0.0) or 0.0), 2),
                "validation_state": item.get("validation_state"),
                "matched_claim": item.get("matched_claim"),
            }
        )

    slim_pool_summary = []
    for item in pool_summary[:12]:
        if not isinstance(item, dict):
            continue
        slim_pool_summary.append(
            {
                "name": item.get("name"),
                "aggregate_score": item.get("aggregate_score"),
            }
        )

    candidate_profile = {
        "job_title": job_title or "Unknown Role",
        "name": candidate_name or safe_claims["name"],
        "email": safe_claims.get("email"),
        "scoring_path": scores.get("scoring_path", state.get("scoring_path", ScoringPath.TEXT_ONLY.value)),
        "companies": slim_companies,
        "projects": slim_projects,
        "education": slim_education,
        "skills_summary": slim_skills,
        "github_summary": github_summary,
        "confirmed_skills": confirmed_skills[:20],
        "unverifiable_skills": unverifiable_skills[:20],
        "contradicted_skills": contradicted_skills[:20],
        "technical_scores_summary": technical_scores_summary,
    }

    chain_input = {
        "job_title": job_title or "Unknown Role",
        "jd_criteria": jd_criteria,
        "meta_criteria": meta_criteria,
        "candidate_name": candidate_name or safe_claims["name"],
        "scoring_path": scores.get("scoring_path", state.get("scoring_path", ScoringPath.TEXT_ONLY.value)),
        "all_candidates_summary": slim_pool_summary,
        "candidate_profile": candidate_profile,
    }

    print(
        f"[CHAIN3A] Projects: {len(slim_projects)}, "
        f"Companies: {len(slim_companies)}, "
        f"First company achievements: "
        f"{slim_companies[0].get('achievements', '')[:100] if slim_companies else 'none'}"
    )

    try:
        chain_out = await run_chain_3a(chain_input)
        chain3a_output = chain_out.model_dump()
    except Exception as e:
        print(f"[CHAIN3A] Using fallback due to: {type(e).__name__}: {e}")
        require_chain3a_success = os.environ.get("CHAIN_3A_REQUIRE_SUCCESS", "0").strip().lower() in {
            "1",
            "true",
            "yes",
        }
        if require_chain3a_success:
            raise RuntimeError(f"Chain 3A failed: {e}") from e

        fallback_meta_scores = []
        for criterion in meta_criteria:
            fallback_meta_scores.append(
                {
                    "criterion": criterion,
                    "score": 0.4,
                    "reasoning": "Assessment unavailable; conservative baseline applied.",
                }
            )
        chain3a_output = {
            "meta_scores": fallback_meta_scores,
            "hr_assessment": infer_hr_assessment_from_claims(safe_claims, job_title),
            "standout_signals": [],
            "concerns": [f"Chain 3A unavailable in this run: {e}"],
            "pool_context": "Pool context unavailable.",
            "recommendation": "Probe Before Deciding",
        }

    reasoning = {
        "standout_signals": chain3a_output.get("standout_signals", []),
        "concerns": chain3a_output.get("concerns", []),
        "pool_context": chain3a_output.get("pool_context", ""),
        "recommendation": chain3a_output.get("recommendation", "Probe Before Deciding"),
    }
    return {"chain3a_output": chain3a_output, "reasoning": reasoning}


def compute_final_score(
    technical_criteria: list[dict],
    meta_criteria: list[dict],
    hr_assessment: dict,
) -> dict:
    technical_component = weighted_average(
        [
            (item.get("adjusted_score"), item.get("weight", 1.0))
            for item in technical_criteria
            if isinstance(item, dict)
        ]
    )
    meta_component = weighted_average(
        [
            (item.get("adjusted_score"), item.get("weight", 1.0))
            for item in meta_criteria
            if isinstance(item, dict)
        ]
    )

    hr_modifier = compute_hr_modifier(hr_assessment)
    hr_component = normalize_hr_component(hr_modifier)
    aggregate = (
        technical_component * TECHNICAL_WEIGHT
        + meta_component * META_WEIGHT
        + hr_component * HR_WEIGHT
    )
    aggregate = max(0.0, min(1.0, aggregate))

    return {
        "aggregate": aggregate,
        "technical_component": technical_component,
        "meta_component": meta_component,
        "hr_modifier": hr_modifier,
        "hr_component": hr_component,
    }


async def merge_final_score(state: CandidateState):
    """
    Node 6: Merge technical + meta + HR + writing quality with path-specific weighting.
    """
    candidate_id = state.get("candidate_id")
    scores = state.get("scores") or {}
    chain3a_output = state.get("chain3a_output") or {}
    scoring_path = state.get("scoring_path", ScoringPath.TEXT_ONLY.value)
    writing_quality = state.get("writing_quality") or {}
    github_signals = state.get("github_signals") or {}

    technical_criteria = scores.get("technical_criteria", [])
    pending_meta = scores.get("meta_criteria", [])
    jd_criteria = scores.get("jd_criteria", [])
    parsed_claims = state.get("parsed_claims") or {}

    pending_meta_map = {}
    for item in pending_meta:
        if not isinstance(item, dict):
            continue
        key = normalize_criterion_name(item.get("criterion"))
        if key:
            pending_meta_map[key] = item

    meta_scores_raw = chain3a_output.get("meta_scores", []) if isinstance(chain3a_output, dict) else []
    merged_meta_criteria = []
    for item in meta_scores_raw:
        if not isinstance(item, dict):
            continue
        criterion = (item.get("criterion") or "").strip()
        if not criterion:
            continue
        criterion_key = normalize_criterion_name(criterion)
        pending = pending_meta_map.get(criterion_key, {})
        canonical_criterion = pending.get("criterion") or criterion
        weight = pending.get("weight", 1.0)
        score = item.get("score", 0.3)
        try:
            score = float(score)
        except Exception:
            score = 0.3
        score = max(0.0, min(1.0, score))
        merged_meta_criteria.append(
            {
                "criterion": canonical_criterion,
                "criterion_type": "meta",
                "weight": weight,
                "matched_claim": None,
                "validation_state": None,
                "base_score": None,
                "multiplier": None,
                "adjusted_score": score,
                "pending_chain3a": False,
                "evidence": item.get("reasoning") or "Meta score generated by Chain 3A.",
            }
        )

    scored_meta_names = {normalize_criterion_name(m["criterion"]) for m in merged_meta_criteria}
    for pending in pending_meta:
        if not isinstance(pending, dict):
            continue
        criterion_name = (pending.get("criterion") or "").strip()
        if not criterion_name or normalize_criterion_name(criterion_name) in scored_meta_names:
            continue
        merged_meta_criteria.append(
            {
                **pending,
                "adjusted_score": 0.3,
                "pending_chain3a": False,
                "evidence": "Chain 3A did not return a score; conservative baseline applied.",
            }
        )

    hr_assessment = chain3a_output.get("hr_assessment") if isinstance(chain3a_output, dict) else None
    fallback_hr = infer_hr_assessment_from_claims(parsed_claims, scores.get("job_title", ""))
    hr_assessment = merge_hr_assessment_with_fallback(hr_assessment, fallback_hr)

    # Override LLM's total_years with mathematically computed value
    companies = parsed_claims.get("companies") or []
    if companies:
        computed_years = compute_total_experience_years(companies)
        if computed_years > 0:
            if isinstance(hr_assessment, dict):
                exp = hr_assessment.get("experience", {})
                if isinstance(exp, dict):
                    llm_years = exp.get("total_relevant_years", 0)
                    if abs(computed_years - float(llm_years or 0)) > 0.5:
                        print(f"[HR] Overriding LLM total_years {llm_years} → computed {computed_years}")
                        exp["total_relevant_years"] = computed_years

    _tech_avg = weighted_average(
        [
            (item.get("adjusted_score"), item.get("weight", 1.0))
            for item in technical_criteria
            if isinstance(item, dict)
        ]
    )
    technical_component = _tech_avg if technical_criteria else 0.5
    _meta_avg = weighted_average(
        [
            (item.get("adjusted_score"), item.get("weight", 1.0))
            for item in merged_meta_criteria
            if isinstance(item, dict)
        ]
    )
    meta_component = _meta_avg if merged_meta_criteria else 0.4

    hr_modifier = compute_hr_modifier(hr_assessment)
    hr_component = normalize_hr_component(hr_modifier)
    _raw_wm = _safe_float(writing_quality.get("global_modifier", 1.0))
    writing_modifier = max(0.5, min(1.5, _raw_wm if _raw_wm is not None and _raw_wm > 0 else 1.0))

    if scoring_path == ScoringPath.GITHUB_AND_TEXT.value:
        commits = int(github_signals.get("commits_last_90_days", 0) or 0) if isinstance(github_signals, dict) else 0
        original_repos = int(github_signals.get("original_repos", 0) or 0) if isinstance(github_signals, dict) else 0
        if commits > 10:
            github_bonus = 0.05
        elif original_repos >= 3:
            github_bonus = 0.03
        else:
            github_bonus = 0.01

        # Weights — GitHub path: Tech 45% | Meta 30% | HR 20% | GitHub bonus 5%
        aggregate = (
            technical_component * 0.45
            + meta_component * 0.30
            + hr_component * 0.20
            + github_bonus * 0.05
        ) * writing_modifier
        scoring_note = (
            "Score: Technical 45% + Meta 30% + HR 20% + GitHub bonus 5% "
            "(consistency, depth, quantitative evidence, writing quality)"
        )
    else:
        # Weights — Text-only path: Tech 40% | Meta 35% | HR 25%
        aggregate = (
            technical_component * TECHNICAL_WEIGHT
            + meta_component * META_WEIGHT
            + hr_component * HR_WEIGHT
        ) * writing_modifier
        scoring_note = (
            f"Score: Technical {int(TECHNICAL_WEIGHT * 100)}% + "
            f"Meta {int(META_WEIGHT * 100)}% + HR {int(HR_WEIGHT * 100)}% "
            "(no GitHub profile — experience, education, and soft skills weighted higher)"
        )

    aggregate = max(0.0, min(1.0, aggregate))

    chain_recommendation = chain3a_output.get("recommendation", "Probe Before Deciding")
    recommendation_floor = derive_recommendation_floor(aggregate, hr_assessment)
    final_recommendation = (
        chain_recommendation
        if recommendation_rank(chain_recommendation) >= recommendation_rank(recommendation_floor)
        else recommendation_floor
    )

    final_scores = {
        "aggregate": aggregate,
        "technical_component": technical_component,
        "meta_component": meta_component,
        "hr_modifier": hr_modifier,
        "hr_component": hr_component,
        "writing_modifier": writing_modifier,
        "scoring_path": scoring_path,
        "scoring_note": scoring_note,
        "technical_criteria": technical_criteria,
        "meta_criteria": merged_meta_criteria,
        "jd_criteria": jd_criteria,
        "job_title": scores.get("job_title", ""),
        "hr_assessment": hr_assessment,
        "recommendation": final_recommendation,
    }

    reasoning = {
        "standout_signals": chain3a_output.get("standout_signals", []),
        "concerns": chain3a_output.get("concerns", []),
        "pool_context": chain3a_output.get("pool_context", ""),
        "recommendation": final_recommendation,
    }

    try:
        supabase.table("candidates").update(
            {
                "aggregate_score": aggregate,
                "scores": final_scores,
                "reasoning": reasoning,
            }
        ).eq("id", candidate_id).execute()
    except Exception as e:
        raise RuntimeError(f"Failed to persist final merged scoring for candidate_id={candidate_id}: {e}")

    return {"scores": final_scores, "reasoning": reasoning}


async def generate_questions(state: CandidateState):
    candidate_id = state.get("candidate_id")
    scores = state.get("scores") or {}
    chain3a_output = state.get("chain3a_output") or {}
    validation_states = state.get("validation_states", {}).get("skills", [])
    parsed_claims = state.get("parsed_claims") or {}

    screening_context = {
        "candidate_id": candidate_id,
        "parsed_claims": parsed_claims,
        "jd_criteria": scores.get("jd_criteria", []),
        "technical_scores": scores.get("technical_criteria", []),
        "meta_scores": chain3a_output.get("meta_scores", []),
        "hr_assessment": chain3a_output.get("hr_assessment", {}),
        "validation_states": validation_states,
        "aggregate_score": scores.get("aggregate"),
        "recommendation": scores.get("recommendation") or chain3a_output.get("recommendation") or "Probe Before Deciding",
    }

    try:
        structured = (await generate_interview_questions(screening_context)).model_dump()
    except Exception as e:
        structured = {
            "verification_questions": [],
            "depth_questions": [],
            "gap_questions": [
                {
                    "question": "Walk me through the most complex production system you built and your exact role in it.",
                    "question_type": "gap",
                    "target_claim": "meta_criteria",
                    "rationale": f"Chain 3B unavailable in this run: {e}",
                    "what_good_looks_like": "Specific architecture decisions, scale constraints, and measurable outcomes.",
                    "red_flags": "Vague claims without concrete ownership or production impact.",
                }
            ],
        }

    flat_questions = []
    for bucket in ("verification_questions", "depth_questions", "gap_questions"):
        for item in structured.get(bucket, []):
            question_text = (item or {}).get("question")
            if question_text:
                flat_questions.append(question_text)

    return {"interview_questions": {"structured": structured, "flat": flat_questions}}


async def write_candidate_result(state: CandidateState):
    candidate_id = state.get("candidate_id")
    if not candidate_id:
        raise ValueError("write_candidate_result missing candidate_id")

    parsed_claims = _strip_null_chars(state.get("parsed_claims") or {})
    scores = _strip_null_chars(state.get("scores") or {})
    chain3a_output = _strip_null_chars(state.get("chain3a_output") or {})
    reasoning = _strip_null_chars(state.get("reasoning") or {})
    validation_states = _strip_null_chars(state.get("validation_states", {}).get("skills", []))
    interview_questions = _strip_null_chars(state.get("interview_questions") or {})
    flat_questions = interview_questions.get("flat", []) if isinstance(interview_questions, dict) else []

    hr_assessment = scores.get("hr_assessment")
    if not isinstance(hr_assessment, dict):
        hr_assessment = chain3a_output.get("hr_assessment")
    if not isinstance(hr_assessment, dict):
        hr_assessment = default_hr_assessment()

    hire_recommendation_points = chain3a_output.get("hire_recommendation_points") or []
    if not isinstance(hire_recommendation_points, list):
        hire_recommendation_points = []

    # Priority: resume heuristic (most reliable) → Chain3A LLM → GitHub README
    linkedin_url = (parsed_claims or {}).get("linkedin_url") or None
    if not linkedin_url:
        linkedin_url = chain3a_output.get("linkedin_url") or None
    if not linkedin_url:
        _linkedin_pattern = re.compile(r'linkedin\.com/in/[a-zA-Z0-9\-]+')
        for _readme in (state.get("github_signals") or {}).get("recent_readmes") or []:
            if not _readme:
                continue
            _m = _linkedin_pattern.search(str(_readme))
            if _m:
                linkedin_url = f"https://www.{_m.group()}"
                break

    candidate_name = ""
    if isinstance(parsed_claims, dict):
        candidate_name = (parsed_claims.get("name") or "").strip()

    candidate_result_payload = {
        "candidate_id": candidate_id,
        "candidate_name": candidate_name or "Unknown Candidate",
        "final_score": scores.get("aggregate", 0.0) or 0.0,
        "technical_score": scores.get("technical_component", 0.0) or 0.0,
        "meta_score": scores.get("meta_component", 0.0) or 0.0,
        "hr_modifier": scores.get("hr_modifier", 1.0) or 1.0,
        "technical_criteria": scores.get("technical_criteria", []),
        "meta_criteria": chain3a_output.get("meta_scores", []),
        "hr_assessment": hr_assessment,
        "standout_signals": reasoning.get("standout_signals", []),
        "concerns": reasoning.get("concerns", []),
        "pool_context": reasoning.get("pool_context", ""),
        "recommendation": reasoning.get("recommendation", "Probe Before Deciding"),
        "interview_questions": flat_questions,
        "validation_states": validation_states,
        "github_enrichment_status": state.get("enrichment_status", "unknown"),
        "scoring_path": state.get("scoring_path", ScoringPath.TEXT_ONLY.value),
        "github_extraction_status": state.get(
            "github_extraction_status",
            GitHubExtractionStatus.NOT_IN_RESUME.value,
        ),
        "consistency_report": state.get("consistency_report"),
        "depth_signals": state.get("depth_signals"),
        "quantitative_claims": state.get("quantitative_claims"),
        "writing_quality": state.get("writing_quality"),
        "scoring_note": scores.get("scoring_note", ""),
        "hire_recommendation_points": hire_recommendation_points,
        "linkedin_url": linkedin_url,
    }

    candidate_result_payload = _strip_null_chars(candidate_result_payload)

    try:
        candidate_result_payload = CandidateResult(**candidate_result_payload).model_dump()
    except Exception:
        pass

    payload = {
        "parsed_claims": parsed_claims if isinstance(parsed_claims, dict) else {},
        "github_signals": _strip_null_chars(state.get("github_signals") or {}),
        "enrichment_status": _strip_null_chars(state.get("enrichment_status")),
        "parse_status": _strip_null_chars(state.get("parse_status")),
        "interview_questions": interview_questions if isinstance(interview_questions, dict) else {},
        "scores": {
            **(scores if isinstance(scores, dict) else {}),
            "candidate_result": candidate_result_payload,
        },
        "reasoning": reasoning,
        "aggregate_score": scores.get("aggregate"),
    }

    if isinstance(parsed_claims, dict):
        parsed_name = (parsed_claims.get("name") or "").strip()
        parsed_email = (parsed_claims.get("email") or "").strip()
        if parsed_name:
            payload["name"] = parsed_name
        if parsed_email:
            payload["email"] = parsed_email

    payload = _strip_null_chars(payload)

    try:
        supabase.table("candidates").update(payload).eq("id", candidate_id).execute()
    except Exception as e:
        raise RuntimeError(f"Failed to persist candidate result for candidate_id={candidate_id}: {e}")

    # Write new columns separately — silently skipped if columns don't exist yet.
    # Run: ALTER TABLE candidates ADD COLUMN IF NOT EXISTS hire_recommendation_points JSONB DEFAULT '[]';
    #      ALTER TABLE candidates ADD COLUMN IF NOT EXISTS linkedin_url TEXT;
    extra = {}
    if hire_recommendation_points:
        extra["hire_recommendation_points"] = hire_recommendation_points
    if linkedin_url:
        extra["linkedin_url"] = linkedin_url
    if extra:
        extra = _strip_null_chars(extra)
        try:
            supabase.table("candidates").update(extra).eq("id", candidate_id).execute()
        except Exception:
            pass

    return {"candidate_result": candidate_result_payload, "errors": []}


# Backward/forward compatible node aliases for graph wiring.
parse_resume_node = parse_resume
github_enrichment_node = github_enrichment
embed_resume_node = embed_resume
cross_validate_node = cross_validate
score_candidate_node = score_candidate
merge_final_score_node = merge_final_score
generate_questions_node = generate_questions
write_candidate_result_node = write_candidate_result
