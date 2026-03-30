import os
from supabase import create_client, Client

def _clean_env_value(value: str | None) -> str:
    """
    Normalise env values loaded from .env/docker env_file.
    Docker env_file may preserve inline comments, e.g.:
      SUPABASE_URL=https://... # comment
    which breaks host resolution unless stripped.
    """
    if not value:
        return ""
    text = str(value).strip()
    if " #" in text:
        text = text.split(" #", 1)[0].rstrip()
    if text.startswith(("'", '"')) and text.endswith(("'", '"')) and len(text) >= 2:
        text = text[1:-1]
    return text.strip()

def get_supabase_client() -> Client:
    url: str = _clean_env_value(os.environ.get("SUPABASE_URL", ""))
    key: str = _clean_env_value(
        os.environ.get("SUPABASE_SERVICE_ROLE_KEY")
        or os.environ.get("SUPABASE_KEY", "")
    )
    if not url or not key:
        raise ValueError("SUPABASE_URL and SUPABASE_KEY must be set")
    return create_client(url, key)

supabase = get_supabase_client()
