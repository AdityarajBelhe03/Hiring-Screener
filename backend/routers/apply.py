from __future__ import annotations

from fastapi import APIRouter, File, Form, HTTPException, UploadFile

from routers.candidates import _create_candidate_and_enqueue, _extract_resume_markdown
from services.supabase_client import supabase

router = APIRouter(prefix="/apply", tags=["Apply"])


@router.get("/{job_id}")
async def get_job_public(job_id: str):
    try:
        result = (
            supabase.table("jobs")
            .select("title, raw_jd")
            .eq("id", job_id)
            .limit(1)
            .execute()
        )
        if not result.data:
            raise HTTPException(status_code=404, detail=f"Job {job_id} not found")

        row = result.data[0]
        raw_jd = str(row.get("raw_jd") or "")
        summary = raw_jd[:300] + ("..." if len(raw_jd) > 300 else "")

        return {
            "title": row.get("title") or "Open Role",
            "company": "Wednesday Solutions",
            "summary": summary,
        }
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to load public job metadata: {e}")


@router.post("/{job_id}")
async def submit_application(
    job_id: str,
    name: str = Form(""),
    email: str = Form(""),
    phone: str = Form(""),
    linkedin: str = Form(""),
    github_url: str = Form(""),
    cover_note: str = Form(""),
    file: UploadFile | None = File(None),
):
    if not file:
        raise HTTPException(status_code=400, detail="Resume file is required")

    try:
        resume_text = await _extract_resume_markdown(file)
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to parse uploaded resume: {e}")

    candidate_name = name.strip() or "Applicant"
    candidate_email = email.strip() or "applicant@example.local"

    # Keep optional form context in resume text so Chain 2 can read it.
    extra_lines = []
    if phone.strip():
        extra_lines.append(f"Phone: {phone.strip()}")
    if linkedin.strip():
        extra_lines.append(f"LinkedIn: {linkedin.strip()}")
    if cover_note.strip():
        extra_lines.append(f"Cover Note: {cover_note.strip()}")
    if extra_lines:
        resume_text += "\n\n--- Application Metadata ---\n" + "\n".join(extra_lines)

    payload = await _create_candidate_and_enqueue(
        job_id=job_id,
        candidate_name=candidate_name,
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
            filename=file.filename or "resume.pdf"
        )
        supabase.table("candidates").update({"resume_url": resume_url}).eq("id", candidate_id).execute()
        payload["resume_url"] = resume_url
    except Exception as e:
        print(f"Storage upload failed for {candidate_id}: {e}")

    payload["job_id"] = job_id
    return payload
