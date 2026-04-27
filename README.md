# Hiring Screener

AI-powered hiring intelligence platform that screens candidates by combining resume parsing, GitHub enrichment, semantic retrieval, and multi-stage LLM reasoning.

This is not a single prompt workflow. It is a stateful orchestration system designed to make screening **explainable, auditable, and scalable**.

## What It Does

- Ingests a job description and extracts weighted technical + meta criteria.
- Parses resumes into structured claims (skills, experience, projects, education).
- Enriches profiles from GitHub (repos, commits, language history, README/SBOM signals).
- Cross-validates claims, scores evidence quality, and generates interview questions.
- Produces ranked candidates with transparent reasoning and criterion-level evidence.

## LangGraph Architecture (Why It Is Complex)

```mermaid
flowchart TD
    A[Job Created] --> B[Chain 1: JD Criteria Extraction]
    B --> C[Store JD Embeddings + Criteria]
    C --> D[Candidate Pipeline Queue<br/>global + per-tenant limits]
    D --> E[Candidate LangGraph]

    E --> F[parse_resume]
    F --> G[classify_candidate]
    G --> H1[github_enrichment]
    G --> H2[embed_resume]
    G --> H3[consistency_analysis]
    G --> H4[depth_extraction]
    G --> H5[quantitative_mining]
    G --> H6[writing_quality]

    H1 --> I[cross_validate barrier]
    H2 --> I
    H3 --> I
    H4 --> I
    H5 --> I
    H6 --> I

    I --> J[criterion_scoring]
    J --> K[score_candidate]
    K --> L[Chain 3A: reasoning + meta scoring]
    L --> M[merge_final_score]
    M --> N[Chain 3B: interview questions]
    N --> O[write_candidate_result]
```

### Why this design matters

- **Parallel superstep + barrier sync:** six analysis nodes run concurrently, then `cross_validate` waits for all outputs.
- **Hybrid scoring pipeline:** bi-encoder similarity + cross-encoder reranking + validation multipliers + consistency penalties + quantitative boosts.
- **Dynamic scoring paths:** adapts between `github_and_text` and `text_only`.
- **Fair multi-tenant execution:** queue enforces global and per-tenant concurrency caps.
- **Rate-limit resilience:** token budget + semaphore gating + retry/backoff for LLM/API workloads.
- **Auditability:** criterion-level scoring events are persisted for traceability.

## Tech Stack

- **Backend:** FastAPI, LangGraph, LangChain
- **LLM Chains:** OpenAI-compatible models (configured via Groq/Gemini-compatible endpoints)
- **Retrieval/Scoring:** sentence-transformers embeddings, cross-encoder reranker, pgvector
- **Data Layer:** Supabase (Postgres + RLS + Realtime)
- **Frontend:** Next.js (App Router), TypeScript, Tailwind
- **Observability:** MLflow (containerized for local/dev workflows)

## Quick Start (Local)

1. Copy env vars and fill keys.
```bash
cp .env.example .env
```

2. Apply database schema in Supabase (SQL editor).
```sql
-- run file: backend/db/schema.sql
```

3. Start full stack with Docker.
```bash
docker compose up --build
```

4. Open apps.
- Frontend: `http://localhost:3002`
- API docs: `http://localhost:8000/docs`
- MLflow: `http://localhost:5001`

## Key API Flows

- `POST /jobs` -> create job + extract criteria
- `POST /jobs/{job_id}/candidates/upload` -> upload resume + enqueue candidate graph
- `POST /apply/{job_id}` -> public application endpoint (resume + metadata)
- `GET /jobs/{job_id}/candidates` -> ranked candidate outputs
- `GET /jobs/{job_id}/candidates/queue/stats` -> pipeline queue telemetry

## Full Technical Spec

See [`hiring_screener.md`](hiring_screener.md) for the complete engineering masterplan and design rationale.
