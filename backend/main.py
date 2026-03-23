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

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:3000",
        "http://127.0.0.1:3000",
        "*"  # Allow all origins temporarily for MVP Vercel preview URLs
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

@app.get("/health")
def health_check():
    return {"status": "ok", "service": "hiring_screener"}
