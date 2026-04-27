from __future__ import annotations

import asyncio
import json
import re
import tempfile
import traceback
from datetime import datetime
from pathlib import Path
from typing import Any
from uuid import uuid4

import pymupdf4llm
from fastapi import APIRouter, File, Form, HTTPException, UploadFile

from graphs.candidate_graph import compiled_candidate_graph  # noqa: F401 — kept for backward compat
from services.pipeline_queue import pipeline_queue
from services.supabase_client import supabase
from services.token_budget import groq_token_budget

router = APIRouter(prefix="/jobs/{job_id}/candidates", tags=["Candidates"])


def _safe_json(value: Any) -> dict[str, Any]:
    if isinstance(value, dict):
        return value
    if isinstance(value, str):
        text = value.strip()
        if not text:
            return {}
        try:
            parsed = json.loads(text)
            return parsed if isinstance(parsed, dict) else {}
        except Exception:
            return {}
    return {}


def _parse_github_username(url: str | None) -> str:
    if not url:
        return ""
    clean = str(url).strip().rstrip("/")
    if not clean:
        return ""
    if "github.com/" in clean.lower():
        return clean.split("github.com/")[-1].split("/")[0].strip("@")
    return clean.split("/")[-1].strip("@")


def _derive_years(parsed_claims: dict[str, Any], hr_assessment: dict[str, Any]) -> float:
    from nodes.candidate_nodes import compute_total_experience_years

    companies = parsed_claims.get("companies") if isinstance(parsed_claims.get("companies"), list) else []

    # Use the overlap-aware calculation from dates first
    total = compute_total_experience_years(companies)
    if total > 0:
        return total

    exp = hr_assessment.get("experience") if isinstance(hr_assessment, dict) else {}
    try:
        return round(float((exp or {}).get("total_relevant_years") or 0.0), 1)
    except Exception:
        return 0.0


def _derive_title_company(parsed_claims: dict[str, Any]) -> tuple[str, str]:
    companies = parsed_claims.get("companies") if isinstance(parsed_claims.get("companies"), list) else []
    if companies and isinstance(companies[0], dict):
        title = str(companies[0].get("title") or "").strip()
        company = str(companies[0].get("name") or "").strip()
        return title or "Candidate", company or ""
    return "Candidate", ""


def _derive_education(parsed_claims: dict[str, Any]) -> str:
    education = parsed_claims.get("education") if isinstance(parsed_claims.get("education"), list) else []
    if not education or not isinstance(education[0], dict):
        return ""
    degree = str(education[0].get("degree") or "").strip()
    institution = str(education[0].get("institution") or "").strip()
    if degree and institution:
        return f"{degree} · {institution}"
    return degree or institution or ""


def _extract_skill_buckets(validation_states: list[dict[str, Any]], technical_criteria: list[dict[str, Any]]) -> tuple[list[str], list[str], list[str]]:
    confirmed: list[str] = []
    unverifiable: list[str] = []
    gaps: list[str] = []

    for item in validation_states:
        if not isinstance(item, dict):
            continue
        claim = str(item.get("claim") or "").strip()
        state = str(item.get("state") or "").strip().upper()
        if not claim:
            continue
        if state == "CONFIRMED":
            confirmed.append(claim)
        elif state == "UNVERIFIABLE":
            unverifiable.append(claim)
        elif state == "CONTRADICTED":
            gaps.append(claim)

    if not gaps:
        for criterion in technical_criteria:
            if not isinstance(criterion, dict):
                continue
            try:
                adjusted = float(criterion.get("adjusted_score") or 0.0)
            except Exception:
                adjusted = 0.0
            if adjusted < 0.5:
                label = str(criterion.get("criterion") or "").strip()
                if label:
                    gaps.append(label)

    return confirmed[:8], unverifiable[:8], gaps[:8]


def _derive_recommendation(candidate_result: dict[str, Any], scores: dict[str, Any], reasoning: dict[str, Any]) -> str:
    recommendation = (
        candidate_result.get("recommendation")
        or scores.get("recommendation")
        or reasoning.get("recommendation")
        or "Probe Before Deciding"
    )
    text = str(recommendation).strip()
    if text not in {"Prioritise", "Consider", "Probe Before Deciding"}:
        return "Probe Before Deciding"
    return text


def _derive_status(row: dict[str, Any], reasoning: dict[str, Any]) -> str:
    status = row.get("status") or reasoning.get("ui_status") or "active"
    status = str(status)
    if status not in {"active", "shortlisted", "skipped"}:
        return "active"
    return status


def _format_years(value: float) -> str:
    if float(value).is_integer():
        return str(int(value))
    return str(round(float(value), 1)).rstrip("0").rstrip(".")


def _extract_experience_range_from_jd(raw_jd: str | None) -> tuple[float, float] | None:
    text = str(raw_jd or "").lower().strip()
    if not text:
        return None

    range_match = re.search(
        r"(\d+(?:\.\d+)?)\s*(?:-|–|—|to)\s*(\d+(?:\.\d+)?)\s*(?:\+)?\s*(?:years?|yrs?)",
        text,
    )
    if range_match:
        low = float(range_match.group(1))
        high = float(range_match.group(2))
        return min(low, high), max(low, high)

    floor_match = re.search(
        r"(?:at\s+least|min(?:imum)?(?:\s+of)?|over|more\s+than)?\s*"
        r"(\d+(?:\.\d+)?)\s*\+?\s*(?:years?|yrs?)",
        text,
    )
    if floor_match:
        low = float(floor_match.group(1))
        return low, low + 99.0

    return None


def _sanitize_hire_recommendation_points(
    points: list[Any],
    candidate_years: float,
    experience_range: tuple[float, float] | None,
) -> list[str]:
    source = [str(p).strip() for p in (points or []) if str(p).strip()]
    if not source:
        return []

    cleaned: list[str] = []
    for point in source:
        plain = re.sub(r"^[✓✗]\s*", "", point)
        mentions_jd_years = bool(re.search(r"(?:jd|job|role)\s+requires?", plain, re.IGNORECASE)) and bool(
            re.search(r"(year|yr)", plain, re.IGNORECASE)
        )

        if mentions_jd_years and experience_range:
            low, high = experience_range
            tolerance = 0.5
            aligned = (candidate_years >= (low - tolerance)) and (candidate_years <= (high + tolerance))
            if high >= low + 90:
                cleaned.append(
                    (
                        f"✓ Experience aligns with role baseline (minimum {_format_years(low)} years)."
                        if aligned
                        else (
                            f"✗ Role baseline is minimum {_format_years(low)} years; "
                            f"profile indicates {_format_years(candidate_years)} years."
                        )
                    )
                )
            else:
                cleaned.append(
                    (
                        f"✓ Experience aligns with role target ({_format_years(low)}-{_format_years(high)} years)."
                        if aligned
                        else (
                            f"✗ Role target is {_format_years(low)}-{_format_years(high)} years; "
                            f"profile indicates {_format_years(candidate_years)} years."
                        )
                    )
                )
            continue

        cleaned.append(point)

    # Preserve order while removing duplicates.
    return list(dict.fromkeys(cleaned))


def _load_job_raw_jd(job_id: str) -> str:
    try:
        job_res = supabase.table("jobs").select("raw_jd").eq("id", job_id).limit(1).execute()
        if job_res.data:
            return str(job_res.data[0].get("raw_jd") or "")
    except Exception:
        pass
    return ""


def _candidate_payload_from_row(row: dict[str, Any], rank: int, raw_jd: str | None = None) -> dict[str, Any]:
    parsed_claims = _safe_json(row.get("parsed_claims"))
    github_signals = _safe_json(row.get("github_signals"))
    scores = _safe_json(row.get("scores"))
    reasoning = _safe_json(row.get("reasoning"))
    interview_questions_data = _safe_json(row.get("interview_questions"))
    candidate_result = _safe_json(scores.get("candidate_result"))

    candidate_name = str(
        row.get("name")
        or candidate_result.get("candidate_name")
        or parsed_claims.get("name")
        or "Unknown Candidate"
    )
    candidate_id = str(row.get("id"))

    raw_final = candidate_result.get("final_score")
    if raw_final is None:
        raw_final = row.get("aggregate_score")
    try:
        raw_final = float(raw_final or 0.0)
    except Exception:
        raw_final = 0.0

    final_score = raw_final * 100 if raw_final <= 1.0001 else raw_final

    technical_raw = candidate_result.get("technical_score")
    meta_raw = candidate_result.get("meta_score")
    try:
        technical = float(technical_raw) * 100 if technical_raw is not None and float(technical_raw) <= 1.0001 else float(technical_raw or 0.0)
    except Exception:
        technical = 0.0
    try:
        meta = float(meta_raw) * 100 if meta_raw is not None and float(meta_raw) <= 1.0001 else float(meta_raw or 0.0)
    except Exception:
        meta = 0.0

    hr_modifier = candidate_result.get("hr_modifier") or scores.get("hr_modifier") or 1.0
    try:
        hr_modifier = float(hr_modifier)
    except Exception:
        hr_modifier = 1.0

    technical_criteria = candidate_result.get("technical_criteria") if isinstance(candidate_result.get("technical_criteria"), list) else []
    meta_criteria = candidate_result.get("meta_criteria") if isinstance(candidate_result.get("meta_criteria"), list) else []
    hr_assessment = _safe_json(candidate_result.get("hr_assessment"))
    validation_states = candidate_result.get("validation_states") if isinstance(candidate_result.get("validation_states"), list) else []

    confirmed_skills, unverifiable_skills, gap_skills = _extract_skill_buckets(validation_states, technical_criteria)

    recommendation = _derive_recommendation(candidate_result, scores, reasoning)

    title, company = _derive_title_company(parsed_claims)
    years = _derive_years(parsed_claims, hr_assessment)
    education = _derive_education(parsed_claims)
    experience_range = _extract_experience_range_from_jd(raw_jd)
    source_hire_points = (
        row.get("hire_recommendation_points")
        if isinstance(row.get("hire_recommendation_points"), list)
        else candidate_result.get("hire_recommendation_points")
    )
    sanitized_hire_points = _sanitize_hire_recommendation_points(
        source_hire_points if isinstance(source_hire_points, list) else [],
        years,
        experience_range,
    )
    if sanitized_hire_points:
        candidate_result["hire_recommendation_points"] = sanitized_hire_points

    location = (
        _safe_json(hr_assessment.get("location")).get("candidate_location")
        if isinstance(hr_assessment, dict)
        else None
    ) or "Unknown"

    structured_questions = _safe_json(interview_questions_data.get("structured"))
    if not structured_questions:
        structured_questions = {
            "verification_questions": [],
            "depth_questions": [],
            "gap_questions": [],
        }

    github_url = str(row.get("github_url") or parsed_claims.get("github_url") or "")
    github_username = _parse_github_username(github_url)

    payload = {
        "id": candidate_id,
        "candidate_id": candidate_id,
        "candidate_name": candidate_name,
        "name": candidate_name,
        "title": title,
        "company": company,
        "years": years,
        "score": round(final_score),
        "technical": round(technical),
        "meta": round(meta),
        "hr_modifier": hr_modifier,
        "recommendation": recommendation,
        "github": github_username,
        "github_url": github_url,
        "confirmed_skills": confirmed_skills,
        "unverifiable_skills": unverifiable_skills,
        "gap_skills": gap_skills,
        "standout": (candidate_result.get("standout_signals") or [""])[0] if isinstance(candidate_result.get("standout_signals"), list) else "",
        "concern": (candidate_result.get("concerns") or [""])[0] if isinstance(candidate_result.get("concerns"), list) else "",
        "rank": rank,
        "education": education,
        "location": location,
        "status": _derive_status(row, reasoning),
        "created_at": row.get("created_at"),
        "aggregate_score": row.get("aggregate_score"),
        "parse_status": row.get("parse_status"),
        "enrichment_status": row.get("enrichment_status"),
        "github_enrichment_status": candidate_result.get("github_enrichment_status") or row.get("enrichment_status"),
        "candidate_result": candidate_result,
        "technical_criteria": technical_criteria,
        "meta_criteria": meta_criteria,
        "hr_assessment": hr_assessment,
        "standout_signals": candidate_result.get("standout_signals") or [],
        "concerns": candidate_result.get("concerns") or [],
        "pool_context": candidate_result.get("pool_context") or "",
        "interview_questions": interview_questions_data.get("flat") if isinstance(interview_questions_data.get("flat"), list) else candidate_result.get("interview_questions") or [],
        "interview_questions_structured": structured_questions,
        "validation_states": validation_states,
        "parsed_claims": parsed_claims,
        "github_signals": github_signals,
        "resume_url": row.get("resume_url"),
        "hire_recommendation_points": sanitized_hire_points or [],
        "linkedin_url": row.get("linkedin_url") or candidate_result.get("linkedin_url") or None,
    }

    return payload


async def _extract_resume_markdown(file: UploadFile) -> str:
    filename = file.filename or "resume"
    suffix = Path(filename).suffix.lower()

    with tempfile.NamedTemporaryFile(delete=False, suffix=suffix or ".txt", mode="wb") as tmp:
        content = await file.read()
        tmp.write(content)
        tmp_path = tmp.name

    if suffix == ".pdf":
        md_text = pymupdf4llm.to_markdown(tmp_path)

        # Prevent lost/merged links from layout parser output.
        try:
            import pymupdf

            doc = pymupdf.open(tmp_path)
            all_uris = []
            for page in doc:
                for link in page.get_links():
                    if link.get("kind") == pymupdf.LINK_URI and link.get("uri"):
                        all_uris.append(link.get("uri"))
            doc.close()

            if all_uris:
                md_text += "\n\n--- Extracted PDF Links ---\n" + "\n".join(all_uris)
        except Exception:
            pass
        return md_text

    # Basic text fallback for non-PDF uploads.
    try:
        return content.decode("utf-8", errors="ignore")
    except Exception:
        return ""


def _recompute_ranks(job_id: str) -> None:
    try:
        ranked = (
            supabase.table("candidates")
            .select("id, aggregate_score")
            .eq("job_id", job_id)
            .order("aggregate_score", desc=True)
            .execute()
        )
        for idx, row in enumerate(ranked.data or [], start=1):
            supabase.table("candidates").update({"rank": idx}).eq("id", row.get("id")).execute()
    except Exception:
        pass


async def _run_candidate_pipeline(initial_state: dict[str, Any], candidate_id: str, job_id: str) -> None:
    tenant_id = initial_state.get("tenant_id", "default")

    try:
        print(f"[PIPELINE] Starting candidate pipeline candidate_id={candidate_id} job_id={job_id}")
        supabase.table("jobs").update(
            {
                "status": "processing",
                "progress": 35,
                "current_step": "Screening candidate",
            }
        ).eq("id", job_id).execute()

        # Run through PipelineQueue — enforces global + per-tenant concurrency limits.
        # Automatically queues and waits if limits are reached; never drops a candidate.
        await pipeline_queue.run_candidate_pipeline(
            initial_state=initial_state,
            tenant_id=tenant_id,
        )

        _recompute_ranks(job_id)
        supabase.table("jobs").update(
            {
                "status": "complete",
                "progress": 100,
                "current_step": "Screening complete",
            }
        ).eq("id", job_id).execute()
        print(f"[PIPELINE] Completed candidate pipeline candidate_id={candidate_id} job_id={job_id}")
    except Exception as e:
        print(f"[PIPELINE] Candidate pipeline failed candidate_id={candidate_id} job_id={job_id}: {e}")
        traceback.print_exc()
        supabase.table("candidates").update(
            {
                "parse_status": "failed",
                "enrichment_status": "failed",
            }
        ).eq("id", candidate_id).execute()
        supabase.table("jobs").update(
            {
                "status": "failed",
                "current_step": f"Candidate failed: {str(e)[:120]}",
            }
        ).eq("id", job_id).execute()


def _enqueue_candidate_pipeline(initial_state: dict[str, Any], candidate_id: str, job_id: str) -> None:
    asyncio.create_task(_run_candidate_pipeline(initial_state, candidate_id, job_id))


async def _create_candidate_and_enqueue(
    *,
    job_id: str,
    candidate_name: str,
    candidate_email: str,
    github_url: str,
    resume_text: str,
) -> dict[str, Any]:
    try:
        job_res = supabase.table("jobs").select("id, tenant_id").eq("id", job_id).limit(1).execute()
        if not job_res.data:
            raise HTTPException(status_code=404, detail=f"Job {job_id} not found")
        tenant_id = job_res.data[0]["tenant_id"]
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to load job metadata: {e}")

    candidate_id = str(uuid4())
    safe_name = candidate_name.strip() or f"Candidate {candidate_id[:8]}"
    safe_email = candidate_email.strip() if candidate_email.strip() else f"candidate-{candidate_id[:8]}@example.local"

    try:
        supabase.table("candidates").insert(
            {
                "id": candidate_id,
                "job_id": job_id,
                "tenant_id": tenant_id,
                "name": safe_name,
                "email": safe_email,
                "github_url": github_url or None,
                "parse_status": "processing",
                "enrichment_status": "processing",
                "embeddings_stored": False,
            }
        ).execute()
        # Defensive read-after-write check so we don't enqueue a pipeline
        # against a missing candidate row.
        verify = (
            supabase.table("candidates")
            .select("id")
            .eq("id", candidate_id)
            .limit(1)
            .execute()
        )
        if not verify.data:
            raise RuntimeError("candidate insert was not persisted")
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to create candidate record: {e}")

    initial_state = {
        "candidate_id": candidate_id,
        "job_id": job_id,
        "tenant_id": tenant_id,
        "resume_text": resume_text,
        "github_url": github_url or None,
    }

    _enqueue_candidate_pipeline(initial_state, candidate_id, job_id)

    return {
        "candidate_id": candidate_id,
        "status": "processing",
    }


@router.post("/upload")
async def upload_candidate(
    job_id: str,
    file: UploadFile = File(...),
    github_url: str = Form(""),
    candidate_name: str = Form(""),
    candidate_email: str = Form(""),
):
    filename = file.filename or ""
    if not filename:
        raise HTTPException(status_code=400, detail="Missing resume file")

    try:
        resume_text = await _extract_resume_markdown(file)
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to parse resume: {e}")

    inferred_name = candidate_name or Path(filename).stem.replace("_", " ").strip()
    payload = await _create_candidate_and_enqueue(
        job_id=job_id,
        candidate_name=inferred_name,
        candidate_email=candidate_email,
        github_url=github_url,
        resume_text=resume_text,
    )
    
    candidate_id = payload["candidate_id"]
    try:
        await file.seek(0)
        file_bytes = await file.read()
        from utils.storage import upload_resume_pdf
        resume_url = upload_resume_pdf(
            file_bytes=file_bytes,
            candidate_id=candidate_id,
            job_id=job_id,
            filename=filename
        )
        supabase.table("candidates").update({"resume_url": resume_url}).eq("id", candidate_id).execute()
        payload["resume_url"] = resume_url
    except Exception as e:
        print(f"Storage upload failed for {candidate_id}: {e}")

    return payload


@router.post("/test-upload")
async def test_upload_candidate(
    job_id: str,
    file: UploadFile = File(...),
    github_url: str = Form(""),
    candidate_name: str = Form("Test Candidate"),
    candidate_email: str = Form(""),
):
    """Backwards-compatible alias for Swagger/manual testing."""
    return await upload_candidate(
        job_id=job_id,
        file=file,
        github_url=github_url,
        candidate_name=candidate_name,
        candidate_email=candidate_email,
    )


@router.get("")
@router.get("/")
async def list_candidates(job_id: str):
    try:
        raw_jd = _load_job_raw_jd(job_id)
        result = (
            supabase.table("candidates")
            .select("*")
            .eq("job_id", job_id)
            .order("aggregate_score", desc=True)
            .execute()
        )
        rows = result.data or []
        if not rows:
            return []

        payload = [_candidate_payload_from_row(row, rank=idx + 1, raw_jd=raw_jd) for idx, row in enumerate(rows)]
        return payload
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to list candidates: {e}")


@router.get("/{candidate_id}")
async def get_candidate(job_id: str, candidate_id: str):
    try:
        raw_jd = _load_job_raw_jd(job_id)
        result = (
            supabase.table("candidates")
            .select("*")
            .eq("job_id", job_id)
            .eq("id", candidate_id)
            .limit(1)
            .execute()
        )
        if not result.data:
            raise HTTPException(status_code=404, detail=f"Candidate {candidate_id} not found")

        # Rank is computed from sorted candidate list for deterministic ordering.
        ranked = (
            supabase.table("candidates")
            .select("id")
            .eq("job_id", job_id)
            .order("aggregate_score", desc=True)
            .execute()
        )
        id_order = [row.get("id") for row in ranked.data or []]
        rank = id_order.index(candidate_id) + 1 if candidate_id in id_order else 1

        return _candidate_payload_from_row(result.data[0], rank=rank, raw_jd=raw_jd)
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to get candidate: {e}")


def _patch_candidate_status(candidate_id: str, status: str) -> None:
    try:
        supabase.table("candidates").update({"status": status}).eq("id", candidate_id).execute()
        return
    except Exception:
        pass  # status column may not exist yet — fall through to reasoning-based fallback

    # Fallback for DBs where `status` column is not yet migrated.
    try:
        res = supabase.table("candidates").select("reasoning").eq("id", candidate_id).limit(1).execute()
        if not res.data:
            raise HTTPException(status_code=404, detail=f"Candidate {candidate_id} not found")
        reasoning = _safe_json(res.data[0].get("reasoning"))
        reasoning["ui_status"] = status
        supabase.table("candidates").update({"reasoning": reasoning}).eq("id", candidate_id).execute()
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to update candidate status: {e}")


@router.patch("/{candidate_id}/shortlist")
async def shortlist_candidate(job_id: str, candidate_id: str):
    try:
        _patch_candidate_status(candidate_id, "shortlisted")
        return {"status": "shortlisted", "job_id": job_id, "candidate_id": candidate_id}
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to shortlist candidate: {e}")


@router.patch("/{candidate_id}/skip")
async def skip_candidate(job_id: str, candidate_id: str):
    try:
        _patch_candidate_status(candidate_id, "skipped")
        return {"status": "skipped", "job_id": job_id, "candidate_id": candidate_id}
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to skip candidate: {e}")


@router.get("/queue/stats")
async def get_queue_stats(job_id: str):
    """
    Returns current pipeline queue and token budget statistics.
    Useful for monitoring during large batch screening.
    Responds to GET /jobs/{job_id}/candidates/queue/stats.
    """
    return {
        "pipeline_queue": pipeline_queue.stats,
        "token_budget": {
            "current_tpm_usage": groq_token_budget.current_usage,
            "tpm_limit": groq_token_budget.tpm_limit,
            "safety_threshold": int(groq_token_budget.tpm_limit * groq_token_budget.safety_fraction),
            "utilisation_pct": round(
                groq_token_budget.current_usage / groq_token_budget.tpm_limit * 100, 1
            ),
        },
    }


@router.post("/bulk")
async def upload_candidates(job_id: str):
    return {"status": "uploaded", "count": 0, "job_id": job_id}
