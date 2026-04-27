from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from dotenv import load_dotenv

from routers.jobs import router as jobs_router
from routers.candidates import router as candidates_router
from routers.apply import router as apply_router

load_dotenv()

app = FastAPI(title="Hiring Screener API", version="3.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:3000",
        "http://localhost:3001",
        "http://localhost:3002",
        "http://127.0.0.1:3000",
        "http://127.0.0.1:3001",
        "http://127.0.0.1:3002",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# 2. Include Routers
app.include_router(jobs_router)
app.include_router(candidates_router)
app.include_router(apply_router)

@app.get("/health")
def health_check():
    return {"status": "ok", "service": "hiring_screener"}
