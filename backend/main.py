from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from dotenv import load_dotenv

from routers.jobs import router as jobs_router
from routers.candidates import router as candidates_router
from routers.apply import router as apply_router

load_dotenv()

app = FastAPI(title="Hiring Screener API", version="3.0.0")

app.include_router(jobs_router)
app.include_router(candidates_router)
app.include_router(apply_router)

import os as _os

_allowed_origins = [
    "http://localhost:3000",
    "http://127.0.0.1:3000",
]
_vercel_url = _os.getenv("VERCEL_FRONTEND_URL")
if _vercel_url:
    _allowed_origins.append(_vercel_url)

app.add_middleware(
    CORSMiddleware,
    allow_origins=_allowed_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

@app.get("/health")
def health_check():
    return {"status": "ok", "service": "hiring_screener"}
