from __future__ import annotations

from collections import defaultdict
from datetime import datetime
from typing import Any

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel

from nodes.job_nodes import extract_jd_criteria
from services.supabase_client import supabase

router = APIRouter(prefix="/jobs", tags=["Jobs"])


class JobCreateRequest(BaseModel):
    title: str
    raw_jd: str
    tenant_id: str | None = None
    department: str | None = None
    location: str | None = None


def _safe_json(value: Any) -> dict[str, Any]:
    if isinstance(value, dict):
        return value
    return {}


def _format_created(value: Any) -> str:
    if not value:
        return ""
    if isinstance(value, datetime):
        return value.strftime("%b %d, %Y")
    text = str(value)
    try:
        dt = datetime.fromisoformat(text.replace("Z", "+00:00"))
        return dt.strftime("%b %d, %Y")
    except Exception:
        return text[:10]


def _get_recommendation(candidate_row: dict[str, Any]) -> str:
    scores = _safe_json(candidate_row.get("scores"))
    candidate_result = _safe_json(scores.get("candidate_result"))
    reasoning = _safe_json(candidate_row.get("reasoning"))

    rec = (
        candidate_result.get("recommendation")
        or scores.get("recommendation")
        or reasoning.get("recommendation")
        or "Probe Before Deciding"
    )
    return str(rec)


def _build_job_payload(job_row: dict[str, Any], candidate_rows: list[dict[str, Any]]) -> dict[str, Any]:
    prioritise = 0
    consider = 0
    probe = 0

    for row in candidate_rows:
        recommendation = _get_recommendation(row)
        if recommendation == "Prioritise":
            prioritise += 1
        elif recommendation == "Consider":
            consider += 1
        else:
            probe += 1

    return {
        "id": job_row.get("id"),
        "tenant_id": job_row.get("tenant_id"),
        "title": job_row.get("title") or "Untitled Job",
        "department": job_row.get("department") or "Engineering",
        "location": job_row.get("location") or "",
        "created": _format_created(job_row.get("created_at")),
        "created_at": job_row.get("created_at"),
        "status": job_row.get("status") or "queued",
        "progress": job_row.get("progress") or 0,
        "current_step": job_row.get("current_step"),
        "raw_jd": job_row.get("raw_jd") or "",
        "extracted_criteria": job_row.get("extracted_criteria") or {},
        "candidates": len(candidate_rows),
        "prioritise": prioritise,
        "consider": consider,
        "probe": probe,
    }


def _resolve_tenant_id(explicit_tenant_id: str | None) -> str:
    if explicit_tenant_id:
        return explicit_tenant_id

    tenant_res = supabase.table("tenants").select("id").limit(1).execute()
    if tenant_res.data:
        return tenant_res.data[0]["id"]

    tenant_id = "00000000-0000-0000-0000-000000000000"
    try:
        supabase.table("tenants").insert({"id": tenant_id, "name": "Default Test Tenant"}).execute()
    except Exception:
        pass
    return tenant_id


@router.get("")
@router.get("/")
async def list_jobs():
    try:
        jobs_res = supabase.table("jobs").select("*").order("created_at", desc=True).execute()
        jobs = jobs_res.data or []

        job_ids = [row.get("id") for row in jobs if row.get("id")]
        candidates_by_job: dict[str, list[dict[str, Any]]] = defaultdict(list)

        if job_ids:
            candidates_res = (
                supabase.table("candidates")
                .select("job_id, scores, reasoning")
                .in_("job_id", job_ids)
                .neq("status", "skipped")
                .execute()
            )
            for cand in candidates_res.data or []:
                job_id = cand.get("job_id")
                if job_id:
                    candidates_by_job[job_id].append(cand)

        return [_build_job_payload(job, candidates_by_job.get(job.get("id"), [])) for job in jobs]
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to list jobs: {e}")


@router.post("")
@router.post("/")
async def create_job(request: JobCreateRequest):
    """
    Create a job, run Chain 1 extraction immediately, persist extracted criteria.
    """
    try:
        tenant_id = _resolve_tenant_id(request.tenant_id)

        created = (
            supabase.table("jobs")
            .insert(
                {
                    "tenant_id": tenant_id,
                    "title": request.title,
                    "raw_jd": request.raw_jd,
                    "status": "processing",
                    "progress": 10,
                    "current_step": "Extracting criteria",
                }
            )
            .execute()
        )
        if not created.data:
            raise RuntimeError("Jobs insert returned empty response")

        job_row = created.data[0]
        job_id = job_row["id"]

        result_state = await extract_jd_criteria(
            {
                "job_id": job_id,
                "tenant_id": tenant_id,
                "raw_jd": request.raw_jd,
            }
        )

        updated = (
            supabase.table("jobs")
            .update(
                {
                    "extracted_criteria": result_state["jd_criteria"],
                    "status": "queued",
                    "progress": 25,
                    "current_step": "Ready for screening",
                }
            )
            .eq("id", job_id)
            .execute()
        )
        updated_row = (updated.data or [job_row])[0]
        response_payload = _build_job_payload(updated_row, [])
        response_payload["extracted_criteria"] = result_state["jd_criteria"]
        return response_payload
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Job creation failed: {e}")


@router.post("/{job_id}/screen")
async def start_screening(job_id: str):
    """
    Marks a job as processing only when there is real in-flight work.
    Candidate scoring is triggered by upload/apply endpoints.
    """
    try:
        existing = (
            supabase.table("jobs")
            .select("id, status, progress")
            .eq("id", job_id)
            .limit(1)
            .execute()
        )
        if not existing.data:
            raise HTTPException(status_code=404, detail=f"Job {job_id} not found")
        job_row = existing.data[0]

        candidates_res = (
            supabase.table("candidates")
            .select("id, aggregate_score, parse_status, enrichment_status")
            .eq("job_id", job_id)
            .execute()
        )
        candidate_rows = candidates_res.data or []

        if not candidate_rows:
            supabase.table("jobs").update(
                {
                    "status": "queued",
                    "progress": 25,
                    "current_step": "Ready for screening - upload resumes",
                }
            ).eq("id", job_id).execute()
            return {
                "status": "idle",
                "job_id": job_id,
                "pending_candidates": 0,
                "message": "No candidates to screen. Upload resumes first.",
            }

        pending_candidates = []
        active_candidates = []
        for cand in candidate_rows:
            parse_status = str(cand.get("parse_status") or "").strip().lower()
            enrichment_status = str(cand.get("enrichment_status") or "").strip().lower()
            aggregate_score = cand.get("aggregate_score")

            is_pending = (
                aggregate_score is None
                or parse_status in {"processing", "queued"}
                or enrichment_status in {"processing", "queued"}
            )
            if is_pending:
                pending_candidates.append(cand)

            is_active = parse_status == "processing" or enrichment_status == "processing"
            if is_active:
                active_candidates.append(cand)

        if not pending_candidates:
            supabase.table("jobs").update(
                {
                    "status": "complete",
                    "progress": 100,
                    "current_step": "Screening complete",
                }
            ).eq("id", job_id).execute()
            return {
                "status": "complete",
                "job_id": job_id,
                "pending_candidates": 0,
                "message": "All candidates are already screened.",
            }

        job_status = str(job_row.get("status") or "").strip().lower()
        if active_candidates or job_status == "processing":
            current_progress = job_row.get("progress")
            try:
                current_progress_num = int(current_progress or 0)
            except Exception:
                current_progress_num = 0

            supabase.table("jobs").update(
                {
                    "status": "processing",
                    "progress": max(35, current_progress_num),
                    "current_step": "Screening candidates",
                }
            ).eq("id", job_id).execute()
            return {
                "status": "processing",
                "job_id": job_id,
                "pending_candidates": len(pending_candidates),
                "message": "Screening in progress.",
            }

        # Pending candidates exist, but there is no active worker.
        supabase.table("jobs").update(
            {
                "status": "queued",
                "progress": 25,
                "current_step": "Pending candidates detected - waiting for queued processing",
            }
        ).eq("id", job_id).execute()
        raise HTTPException(
            status_code=409,
            detail=(
                "Candidates are pending but no active screening task was found. "
                "Upload a resume or submit an application to queue processing."
            ),
        )
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to start screening: {e}")


@router.get("/{job_id}")
async def get_job(job_id: str):
    try:
        job_res = supabase.table("jobs").select("*").eq("id", job_id).limit(1).execute()
        if not job_res.data:
            raise HTTPException(status_code=404, detail=f"Job {job_id} not found")
        job_row = job_res.data[0]

        cand_res = (
            supabase.table("candidates")
            .select("job_id, scores, reasoning")
            .eq("job_id", job_id)
            .neq("status", "skipped")
            .execute()
        )
        candidates = cand_res.data or []

        return _build_job_payload(job_row, candidates)
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to load job {job_id}: {e}")
