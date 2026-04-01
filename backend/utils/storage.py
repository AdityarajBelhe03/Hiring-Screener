import os
from supabase import create_client, Client

supabase: Client = create_client(
    os.environ["SUPABASE_URL"],
    os.environ.get("SUPABASE_SERVICE_KEY", os.environ.get("SUPABASE_KEY"))  # fallback to SUPABASE_KEY since that's what's in .env
)

def upload_resume_pdf(
    file_bytes: bytes,
    candidate_id: str,
    job_id: str,
    filename: str
) -> str:
    """
    Uploads a PDF to Supabase Storage and returns the public URL.
    Path: resume/{job_id}/{candidate_id}.pdf
    """
    storage_path = f"{job_id}/{candidate_id}.pdf"

    # Upload — upsert=True overwrites if already exists
    response = supabase.storage.from_("resume").upload(
        path=storage_path,
        file=file_bytes,
        file_options={
            "content-type": "application/pdf",
            "upsert": "true"
        }
    )

    # Get permanent public URL
    public_url_response = supabase.storage.from_("resume").get_public_url(storage_path)
    # get_public_url returns a string representing the URL
    return public_url_response
