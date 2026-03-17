# AI-Powered Hiring Screener — Full Engineering Masterplan v3.0
### Cross-Validation Engine for Honest Candidate Intelligence
*Finalised: March 2026 | Version: 3.0 — Complete Implementation Blueprint*

---

## Table of Contents

1. [Product Overview & Core Philosophy](#1-product-overview--core-philosophy)
2. [Target Audience & User Personas](#2-target-audience--user-personas)
3. [User Flows](#3-user-flows)
4. [Complete Tech Stack](#4-complete-tech-stack)
5. [LangGraph Pipeline Architecture](#5-langgraph-pipeline-architecture)
6. [Chain Architecture — All 4 LLM Chains](#6-chain-architecture--all-4-llm-chains)
7. [LLM Models — Final Decisions](#7-llm-models--final-decisions)
8. [Resume Parsing Pipeline](#8-resume-parsing-pipeline)
9. [GitHub REST API Enrichment](#9-github-rest-api-enrichment)
10. [Embedding Strategy — BGE-M3 & pgvector](#10-embedding-strategy--bge-m3--pgvector)
11. [Cross-Validation Engine](#11-cross-validation-engine)
12. [Scoring Formula](#12-scoring-formula)
13. [LLM Reasoning Layer — Chain 3A](#13-llm-reasoning-layer--chain-3a)
14. [Interview Question Generation — Chain 3B](#14-interview-question-generation--chain-3b)
15. [Post-Interview Feedback & Chain 4](#15-post-interview-feedback--chain-4)
16. [Concurrency, Rate Limiting & Multi-User Architecture](#16-concurrency-rate-limiting--multi-user-architecture)
17. [Multi-Tenant & Multi-Hiring-Manager Design](#17-multi-tenant--multi-hiring-manager-design)
18. [Data Model](#18-data-model)
19. [API Design](#19-api-design)
20. [Frontend Architecture](#20-frontend-architecture)
21. [Realtime Progress Updates](#21-realtime-progress-updates)
22. [Error Handling Strategy](#22-error-handling-strategy)
23. [MLflow — Observability & Learning Loop](#23-mlflow--observability--learning-loop)
24. [Docker Setup](#24-docker-setup)
25. [CD Pipeline — GitHub Actions](#25-cd-pipeline--github-actions)
26. [Infrastructure — Free Tier MVP Stack](#26-infrastructure--free-tier-mvp-stack)
27. [Security & Compliance](#27-security--compliance)
28. [Development Phases](#28-development-phases)
29. [Monetisation](#29-monetisation)
30. [Future Expansion](#30-future-expansion)

---

## 1. Product Overview & Core Philosophy

### What It Is
A B2B SaaS hiring intelligence platform that goes beyond resume ranking by cross-validating what candidates *claim* against what they can *actually demonstrate* — using GitHub activity, semantic embeddings, and deterministic scoring — then layering LLM reasoning on top to produce a prioritised, evidence-backed candidate shortlist.

### The Core Problem
Candidates pass initial screening because they look good on paper, then fail round 1 interviews because they cannot substantiate their resume claims. Existing tools (Wellfound, LinkedIn Recruiter, ATS systems) take resumes at face value. This product does not.

### The Core Differentiator: Cross-Validation Engine
Every resume claim gets one of three validation states:

| State | Meaning | Score Impact |
|---|---|---|
| **CONFIRMED** | GitHub activity actively supports the claim | Multiplier: ×1.2 |
| **CONTRADICTED** | GitHub data actively contradicts the claim | Multiplier: ×0.4 + flagged with cited evidence |
| **UNVERIFIABLE** | No GitHub data available to confirm or deny | Multiplier: ×0.8, zero penalty |

**Ethical foundation:** Absence of evidence is never treated as evidence of absence. A candidate without a GitHub profile is never penalised — they are scored on resume only with the same multiplier as UNVERIFIABLE. This is both the product's ethical foundation and its legal defensibility under DPDP Act 2023.

### What Makes This Defensible
The ranking and scoring is **100% deterministic code** — not an LLM. Every score has a traceable formula. Every formula input has a cited evidence string. The LLM only reads and writes — it never judges.

```
If an LLM decided rankings:
  "Why is Candidate A ranked above B?" → "The AI thought so" ← legally indefensible

If deterministic formula decides rankings:
  "Why is Candidate A ranked above B?" →
  "Candidate A's Python claim was CONFIRMED by GitHub (×1.2 multiplier).
   Candidate B's Python claim was CONTRADICTED — first commit 18 months ago
   despite claiming 5 years." ← fully auditable
```

### Strategic Moat
A per-tenant learning loop that recalibrates scoring weights based on actual hire outcomes at each company. The longer a company uses the platform, the more predictive its scores become — creating genuine, compounding switching cost.

---

## 2. Target Audience & User Personas

### Primary (MVP)
**Wednesday Solutions** — internal dogfood customer. Technology consulting firm in Pune with 20–40 hires/year across technical and non-technical roles. No existing ATS. Technical team comfortable with rough edges.

### Secondary (Post-MVP)
Early-stage startup clients of Wednesday, acquired via warm referral. Same profile: small-to-mid hiring volume, no incumbent ATS, startup-speed decision making.

### Long-Term ICP
Indian market first — tech-forward SMBs and growth-stage startups hiring engineering and product talent. Potential US/EU expansion post-PMF, subject to significantly higher compliance investment.

### 2.1 Hiring Manager Persona
- **Who:** Engineering lead, HR manager, or team head at a startup or tech firm
- **Responsibilities:** Create jobs, upload JDs, review extracted criteria, upload or invite candidates, review ranked shortlist, use generated interview questions
- **Interface expectation:** Clean dashboard, plain language, scannable candidate list with clear flags
- **Does NOT** need to interpret scores manually — every number comes with a plain-language explanation

### 2.2 Candidate Persona
- **Who:** Any applicant to the role — technical or non-technical
- **Responsibilities:** Submit resume via bulk upload (by hiring manager) or via shareable application form link. Optionally provide a GitHub profile URL
- **Interface expectation:** Simple one-page form with clear consent statement; no account needed
- **GitHub is strictly opt-in** — never penalised for absence

---

## 3. User Flows

### 3.1 Job Setup Flow
1. Hiring manager creates a new role and pastes the Job Description
2. **Chain 1 (Gemini 2.5 Flash)** reads the JD and extracts structured evaluation criteria
3. Hiring manager reviews extracted criteria and adjusts weights if needed
4. A shareable candidate application form link is generated: `app.domain.com/apply/{job_id}`

### 3.2 Candidate Intake — Two Paths

**Path A — Bulk Upload:**
- Hiring manager uploads PDF/DOCX resumes in batch
- Limits: 10MB per resume, 200 candidates per batch at MVP

**Path B — Application Form (candidate-facing):**
```
URL: app.domain.com/apply/{job_id}

Fields:
  Full name       (required)
  Email           (required)
  Resume upload   (required — PDF or DOCX)
  GitHub URL      (optional — explicitly labelled as opt-in)
  Portfolio URL   (optional)
  LinkedIn URL    (optional, for non-technical roles)

DPDP-compliant consent (required, above submit button):
  "By submitting this form, you consent to [Company Name] processing
   your application data, including publicly available GitHub profile
   information if provided, to evaluate your candidacy for this role.
   Your data will be retained for 6 months following role closure and
   will not be shared with third parties."
```

### 3.3 Screening Pipeline Flow
1. System parses each resume (pymupdf4llm → Markdown → Chain 2 → structured claims)
2. If GitHub URL provided: async enrichment pipeline fires (GitHub REST API)
3. BGE-M3 embeds JD criteria and resume chunks simultaneously
4. Cross-validation engine assigns CONFIRMED / CONTRADICTED / UNVERIFIABLE per claim
5. Deterministic scoring formula computes per-criterion and aggregate scores
6. Chain 3A generates reasoning summary per candidate
7. Chain 3B generates personalised interview questions per candidate
8. Candidates ranked by aggregate score descending
9. Hiring manager reviews ranked pipeline with full evidence

### 3.4 Post-Interview Flow (Post-MVP)
1. Interviewer submits free-text scorecard after interview
2. **Chain 4 (Gemini 2.5 Flash)** standardises feedback into structured outcome data
3. Structured data stored against original screening scores
4. Learning loop begins correlating screening signals with hire outcomes
5. If second round needed: Chain 3B generates follow-up questions informed by round 1 findings

---

## 4. Complete Tech Stack

### 4.1 MVP Stack

| Layer | Technology | Rationale |
|---|---|---|
| **Frontend** | Next.js 14 (App Router) | Team's existing stack; fast to build data-heavy UI |
| **Backend** | FastAPI + Python 3.12 | Native asyncio; ideal for concurrent API calls and LLM orchestration |
| **LLM Orchestration** | LangGraph (not LangChain) | Graph-based execution, parallel supersteps, built-in state management, checkpointing |
| **Async HTTP** | httpx + asyncio | Non-blocking GitHub API calls |
| **Async Jobs** | FastAPI BackgroundTasks | Sufficient for Wednesday's volume; no Redis/Celery overhead at MVP |
| **Database** | Supabase (PostgreSQL) | Structured data + pgvector + Realtime + Auth in one managed service |
| **Vector Search** | pgvector (Supabase) | Eliminates Pinecone dependency at MVP volume |
| **Realtime UI** | Supabase Realtime | WebSocket push for job progress — no polling needed |
| **PDF Parsing** | pymupdf4llm | Converts PDF → clean Markdown, preserving layout and section structure |
| **DOCX Parsing** | python-docx | DOCX → raw text extraction |
| **Embeddings** | BGE-M3 (BAAI/bge-m3) | 3-in-1 hybrid embedding: dense + sparse + ColBERT; 8,192 token context |
| **LLM — Quality** | Gemini 2.5 Flash | Chains 1, 2, 4 — 1M context, structured JSON, native Pydantic schema support |
| **LLM — Speed** | GPT-OSS 120B on Groq | Chains 3A, 3B — reasoning model, proven on CV extraction, fast via Groq LPU |
| **GitHub Enrichment** | GitHub REST API + PAT pool | Authenticated; 5,000 req/hr per token |
| **Auth** | Supabase Auth | Built-in JWT, minimal setup |
| **Containerisation** | Docker + docker-compose | Reproducible local dev and deployment |
| **Deployment** | Render (backend) + Vercel (frontend) | Zero-config deploy; no Terraform at MVP |
| **Observability** | MLflow (post-MVP) | Prompt versioning, score drift tracking, learning loop metrics |

### 4.2 Post-MVP Upgrades

| Layer | Upgrade | Trigger |
|---|---|---|
| Async Jobs | Redis + Celery | When volume exceeds ~50 concurrent candidates/hour |
| Vector Search | Pinecone | When filtering complexity exceeds pgvector |
| Infra-as-Code | Terraform + GitHub Actions | When multi-tenant production deploy needs repeatability |
| ML Tracking | MLflow (activate) | When N ≥ 30 hire outcomes per role type |
| GitHub Tokens | PAT pool + AWS Secrets Manager | When single-PAT rate limit approaches |
| Enrichment | GitLab + Bitbucket APIs | Natural post-MVP extension |
| Embeddings | text-embedding-3-small (OpenAI) | When embedding quality becomes a measurable bottleneck |
| Deployment | AWS ECS + Cloud Run | When Render/Railway limits are hit |

---

## 5. LangGraph Pipeline Architecture

### Why LangGraph Over LangChain

LangChain uses a linear execution model — one step follows the next. LangGraph uses a graph-based architecture where nodes represent processing steps and edges define flow, supporting:
- **Parallel supersteps** — multiple nodes running simultaneously
- **Shared state** — all nodes read and write to one central state object
- **Checkpointing** — crash recovery by resuming from last completed node
- **Send API** — map-reduce pattern for processing all candidates in parallel
- **`max_concurrency`** — built-in rate limiting replacing asyncio.Semaphore

### 5.1 State Definitions

```python
from typing import TypedDict, Annotated, Literal
from operator import add

# ── JOB-LEVEL STATE (outer graph) ────────────────────────────────
class JobState(TypedDict):
    job_id:         str
    tenant_id:      str
    hiring_manager_id: str
    raw_jd:         str
    jd_criteria:    dict        # filled by Chain 1 node
    candidates:     list        # filled by load_candidates node
    all_results:    Annotated[list, add]  # each candidate result appended
    final_ranking:  list        # filled by rank_and_reason node
    status:         str         # queued | processing | complete | failed
    progress:       int         # 0–100

# ── CANDIDATE-LEVEL STATE (inner subgraph) ───────────────────────
class CandidateState(TypedDict):
    # Identity
    job_id:             str
    candidate_id:       str
    tenant_id:          str

    # Inputs
    resume_text:        str
    github_url:         str | None
    jd_criteria:        dict

    # Progressively filled by nodes
    parsed_claims:      dict        # Chain 2 output
    github_signals:     dict        # GitHub enrichment output
    embeddings:         dict        # BGE-M3 output
    validation_states:  dict        # cross-validation output
    scores:             dict        # scoring formula output
    reasoning:          dict        # Chain 3A output
    interview_questions: dict       # Chain 3B output

    # Status
    enrichment_status:  str         # completed | sparse | failed | no_github
    parse_status:       str         # parsed | manual_review_required | failed
    errors:             Annotated[list, add]  # accumulate, never overwrite
```

### 5.2 Job-Level Graph (Outer)

```
START
  ↓
extract_jd_criteria  (Chain 1 — Gemini 2.5 Flash)
  ↓
load_candidates      (DB fetch all candidates for this job)
  ↓
dispatch_candidates  (Send API — fans out one subgraph per candidate)
  ↓
[all candidate subgraphs run in parallel — max_concurrency=10]
  ↓
rank_and_reason      (Chain 3A — GPT-OSS 120B — runs on ALL results)
  ↓
write_final_ranking  (DB write + Supabase Realtime trigger)
  ↓
END
```

```python
from langgraph.graph import StateGraph, START, END
from langgraph.types import Send
from langgraph.checkpoint.postgres.aio import AsyncPostgresSaver

job_graph = StateGraph(JobState)

job_graph.add_node("extract_jd_criteria",  extract_jd_criteria)
job_graph.add_node("load_candidates",      load_candidates)
job_graph.add_node("process_candidate",    candidate_subgraph)  # compiled subgraph
job_graph.add_node("rank_and_reason",      rank_and_reason)
job_graph.add_node("write_final_ranking",  write_final_ranking)

job_graph.add_edge(START,                  "extract_jd_criteria")
job_graph.add_edge("extract_jd_criteria",  "load_candidates")
job_graph.add_conditional_edges("load_candidates", dispatch_candidates)
job_graph.add_edge("process_candidate",    "rank_and_reason")
job_graph.add_edge("rank_and_reason",      "write_final_ranking")
job_graph.add_edge("write_final_ranking",   END)

# Compile with Supabase-backed checkpointer
checkpointer = AsyncPostgresSaver.from_conn_string(os.environ["SUPABASE_DB_URL"])
compiled_job_graph = job_graph.compile(checkpointer=checkpointer)

# Dispatch function using Send API
def dispatch_candidates(state: JobState):
    return [
        Send("process_candidate", {
            "candidate_id": c["id"],
            "resume_text":  c["resume_text"],
            "github_url":   c.get("github_url"),
            "jd_criteria":  state["jd_criteria"],
            "job_id":       state["job_id"],
            "tenant_id":    state["tenant_id"],
        })
        for c in state["candidates"]
    ]
```

### 5.3 Candidate-Level Subgraph (Inner — Parallel Superstep)

```
START
  ↓
parse_resume          (pymupdf4llm → Chain 2 — Gemini 2.5 Flash)
  ↓              ↓
github_          embed_resume     ← PARALLEL SUPERSTEP
enrichment       (BGE-M3)           these two run simultaneously
(GitHub API)       ↓
  ↓          ← LangGraph waits for BOTH before proceeding →
cross_validate    (deterministic logic — CONFIRMED/CONTRADICTED/UNVERIFIABLE)
  ↓
score_candidate   (deterministic formula — pgvector cosine similarity)
  ↓
generate_questions (Chain 3B — GPT-OSS 120B)
  ↓
write_candidate_result (DB write + progress update)
  ↓
END → result appended to JobState.all_results
```

```python
candidate_graph = StateGraph(CandidateState)

candidate_graph.add_node("parse_resume",          parse_resume)
candidate_graph.add_node("github_enrichment",     github_enrichment)
candidate_graph.add_node("embed_resume",          embed_resume)
candidate_graph.add_node("cross_validate",        cross_validate)
candidate_graph.add_node("score_candidate",       score_candidate)
candidate_graph.add_node("generate_questions",    generate_questions)
candidate_graph.add_node("write_candidate_result",write_candidate_result)

candidate_graph.add_edge(START,               "parse_resume")

# Parallel superstep — both fire after parse_resume completes
candidate_graph.add_edge("parse_resume",      "github_enrichment")
candidate_graph.add_edge("parse_resume",      "embed_resume")

# cross_validate waits for BOTH (automatic in LangGraph)
candidate_graph.add_edge("github_enrichment", "cross_validate")
candidate_graph.add_edge("embed_resume",       "cross_validate")

candidate_graph.add_edge("cross_validate",    "score_candidate")
candidate_graph.add_edge("score_candidate",   "generate_questions")
candidate_graph.add_edge("generate_questions","write_candidate_result")
candidate_graph.add_edge("write_candidate_result", END)

candidate_subgraph = candidate_graph.compile()
```

---

## 6. Chain Architecture — All 4 LLM Chains

All chains use LangGraph nodes with Pydantic output parsers for structured, type-safe responses. Prompt templates are stored as versioned flat files — never hardcoded inline.

```
/prompts/
  v1/
    chain_1_jd_extraction.txt
    chain_2_resume_parsing.txt
    chain_3a_reasoning.txt
    chain_3b_question_generation.txt
    chain_4_feedback_standardisation.txt
```

Each job stores `prompt_version = "v1"` in the database — enabling full reproducibility and safe prompt iteration.

### Chain 1 — JD Criteria Extraction
```
When:   Once per job, at job creation
Model:  Gemini 2.5 Flash
Input:  Raw JD text
Output: Structured evaluation criteria (Pydantic)

class JDCriteria(BaseModel):
    hard_requirements: list[HardRequirement]
        # HardRequirement: { skill, min_years, weight }
    soft_requirements: list[SoftRequirement]
        # SoftRequirement: { signal, weight }
    implicit_signals:  list[ImplicitSignal]
    role_type:         Literal["technical", "non_technical"]
    seniority:         Literal["junior", "mid", "senior"]
```

### Chain 2 — Resume Parsing (Primary Parser)
```
When:   Per candidate, on every resume
Model:  Gemini 2.5 Flash (NOT a fallback — the primary path)
Input:  pymupdf4llm Markdown output of resume
Output: Structured claims (Pydantic)

class ResumeClaims(BaseModel):
    name:      str
    email:     str
    skills:    list[Skill]
        # Skill: { name, claimed_years, context }
    companies: list[Company]
        # Company: { name, title, start_date, end_date, duration_years }
    projects:  list[Project]
        # Project: { name, description, technologies[] }
    education: list[Education]

Note: spaCy has been DROPPED. pymupdf4llm → Gemini is the full pipeline.
pymupdf4llm preserves layout, headings, and reading order far better than
raw PyMuPDF text extraction. Chain 2 is no longer a fallback — it is the
primary and only parsing path.
```

### Chain 3A — Universal Reasoning
```
When:   After ALL candidates scored, on the full pool at once
Model:  GPT-OSS 120B on Groq
Input:  All candidates' scores + GitHub signals + pool statistics
Output: Per-candidate reasoning summary (Pydantic)

class CandidateReasoning(BaseModel):
    standout_signals: list[str]      # 1-3 signals score alone doesn't capture
    concerns:         list[str]      # 1-2 things to probe — never verdicts
    pool_context:     str            # one sentence: where they sit and why
    recommendation:   Literal["Prioritise", "Consider", "Probe Before Deciding"]
    recommendation_reason: str       # one-line evidence-backed reason
```

### Chain 3B — Interview Question Generation
```
When:   Per candidate, after scoring + Chain 3A reasoning
Model:  GPT-OSS 120B on Groq
Input:  parsed_claims + jd_criteria + validation_states + Chain 3A reasoning
Output: Typed interview questions (Pydantic)
Run:    abatch(all_candidates, max_concurrency=10)

class Question(BaseModel):
    question:             str
    question_type:        Literal["verification", "depth", "gap"]
    target_claim:         str   # which resume claim triggered this
    rationale:            str   # why this question is being asked
    what_good_looks_like: str   # what a strong answer sounds like
    red_flags:            str   # answers that should concern the interviewer

class InterviewQuestions(BaseModel):
    verification_questions: list[Question]  # for CONTRADICTED claims
    depth_questions:        list[Question]  # probe confirmed strength ceiling
    gap_questions:          list[Question]  # JD requires, candidate hasn't shown
```

### Chain 4 — Feedback Standardisation (Post-MVP)
```
When:   After each completed interview
Model:  Gemini 2.5 Flash
Input:  Raw interviewer free-text + questions asked + candidate profile
Output: Structured outcome (Pydantic)

class StandardisedFeedback(BaseModel):
    hire_decision:         Literal["strong_yes", "yes", "no", "strong_no"]
    seniority_match:       Literal["above", "match", "below"]
    criterion_outcomes:    list[CriterionOutcome]
        # { criterion, substantiated: bool, interviewer_rating, note }
    screening_accuracy:    ScreeningAccuracy
        # { contradictions_confirmed: bool, overall_score_accurate: bool }
    flags_raised:          list[str]
```

---

## 7. LLM Models — Final Decisions

### Model Assignments

| Chain | Model | Provider | API Key Source |
|---|---|---|---|
| Chain 1 — JD extraction | **Gemini 2.5 Flash** | Google AI Studio | aistudio.google.com |
| Chain 2 — Resume parsing | **Gemini 2.5 Flash** | Google AI Studio | aistudio.google.com |
| Chain 3A — Reasoning | **GPT-OSS 120B** | Groq | console.groq.com |
| Chain 3B — Questions | **GPT-OSS 120B** | Groq | console.groq.com |
| Chain 4 — Feedback (post-MVP) | **Gemini 2.5 Flash** | Google AI Studio | aistudio.google.com |

### Why Gemini 2.5 Flash (Chains 1, 2, 4)
- 1M token context window — entire JD + resume fits without truncation
- Native Pydantic schema support — pass your model class directly, get typed output back
- Best structured JSON output quality on long documents
- Free tier: 1,500 requests/day, 1M tokens/minute on AI Studio
- No credit card required

### Why GPT-OSS 120B on Groq (Chains 3A, 3B)
- Reasoning model — designed for nuanced multi-signal interpretation (exactly Chain 3A)
- Proven on CV-to-JSON extraction benchmarks — concise, Pydantic-friendly output
- Near-parity with o4-mini on reasoning benchmarks
- Groq LPU hardware: ~10× faster than standard inference — critical for Chain 3B abatch()
- Free tier: 14,400 requests/day, no credit card required
- LangChain/LangGraph native integration via `ChatGroq`

### Free vs Paid Decision
Both API keys are free with no credit card. The free tiers are sufficient for all MVP volumes (20–40 hires/year at Wednesday). When first external customers onboard, Gemini's paid tier (~$0.075/1M tokens) and Groq's paid tier are the natural upgrades.

### LLM Configuration

```python
# config/models.py

from langchain_google_genai import ChatGoogleGenerativeAI
from langchain_groq import ChatGroq

llm_gemini = ChatGoogleGenerativeAI(
    model="gemini-2.5-flash",
    api_key=os.environ["GEMINI_API_KEY"],
    temperature=0.1,    # low = consistent structured output
)

llm_groq = ChatGroq(
    model="openai/gpt-oss-120b",
    api_key=os.environ["GROQ_API_KEY"],
    temperature=0.3,    # slight creativity for question generation
)

# Chain assignments — single source of truth
CHAIN_1_LLM  = llm_gemini   # JD extraction
CHAIN_2_LLM  = llm_gemini   # Resume parsing
CHAIN_3A_LLM = llm_groq     # Reasoning
CHAIN_3B_LLM = llm_groq     # Questions
CHAIN_4_LLM  = llm_gemini   # Feedback (post-MVP)
```

---

## 8. Resume Parsing Pipeline

### What Changed From Original Masterplan
- **spaCy: DROPPED** — trained on news/Wikipedia text, not resumes; fails on non-standard layouts
- **PyMuPDF raw text: REPLACED** with `pymupdf4llm` which outputs clean Markdown
- **Chain 2 is now the PRIMARY parser**, not a fallback
- **python-docx: KEPT** for DOCX files (pymupdf4llm handles PDF only)

### Pipeline Steps

```
Resume File (PDF or DOCX)
        ↓
[File type check]
        ├── PDF  → pymupdf4llm.to_markdown(file_path)
        └── DOCX → python-docx → raw text → manual section headers added
        ↓
Clean Markdown / Structured Text
        ↓
Chain 2 (Gemini 2.5 Flash)
  Input: Markdown text + prompt template (chain_2_resume_parsing.txt)
  llm.with_structured_output(ResumeClaims)  ← native Pydantic output
        ↓
ResumeClaims object (fully typed)
        ↓
[Parse failure guard]
  If ResumeClaims is empty / zero skills extracted:
    → candidate.parse_status = "manual_review_required"
    → Visible flag in UI: "⚠ Could not parse resume — manual review needed"
    → Candidate is NEVER silently dropped
```

### Why pymupdf4llm Over PyMuPDF
| | PyMuPDF (raw text) | pymupdf4llm (Markdown) |
|---|---|---|
| Multi-column resumes | Reads columns in wrong order | Preserves column structure |
| Section headers | Lost in raw text | Preserved as Markdown headings |
| Tables | Garbled | Rendered as Markdown tables |
| Reading order | Often scrambled | Corrected |
| Gemini token cost | All text charged | Native text = NOT charged as tokens |

---

## 9. GitHub REST API Enrichment

### Hard Line — What We Will NOT Do
```
❌ Read actual source code files
❌ Fetch file trees or blob contents
❌ Run static analysis on code
❌ Analyse code quality or patterns
❌ Look inside individual functions

Why: Each file = 1 API request. One repo can have 500+ files.
     20 repos × 500 files = 10,000+ requests per candidate.
     Completely impractical and unnecessary.
     README + SBOM gives us what we actually need.
```

### API Endpoints Used (Per Candidate)

**Group 1 — User Profile (1 request, sequential)**
```
GET /users/{username}

Extracts:
  created_at        → account age (new accounts = fake signal)
  public_repos      → total repo count
  followers         → community recognition
  bio               → self-described stack
```

**Group 2 — Repository List (1 request, sequential after Group 1)**
```
GET /users/{username}/repos?sort=pushed&direction=desc&per_page=10

sort=pushed&direction=desc → TOP 10 BY MOST RECENTLY ACTIVE
This gives current repos, not old abandoned ones.

Per repo extracts:
  name, description     → project purpose
  language              → primary language (GitHub-detected)
  stargazers_count      → real-world adoption
  forks_count           → others building on their work
  created_at            → when started
  pushed_at             → last activity (recency)
  fork: true/false      → own work vs fork (filter: exclude pure forks)
  topics[]              → tags: ["machine-learning", "fastapi", "postgres"]
```

**Group 3 — Language Breakdown (1 request per repo — parallel fan-out)**
```
GET /repos/{username}/{repo}/languages

Returns: { "Python": 142800, "JavaScript": 34200, "Shell": 1200 }
Bytes of each language = primary cross-validation signal for skill claims.
```

**Group 4 — Contributor Statistics (2 requests per repo — parallel)**
```
GET /repos/{username}/{repo}/stats/contributors
  Returns: weekly commits (additions, deletions, commit count) for ENTIRE history
  Tells us: did they actually write the code, or just fork-and-star?
  Note: Returns 202 if stats are being computed → retry after 3 seconds

GET /repos/{username}/{repo}/stats/commit_activity
  Returns: last 52 weeks of commit counts
  Tells us: recency + consistency pattern vs one-week bursts
```

**Group 5 — README Content (1 request per repo — parallel)**
```
GET /repos/{username}/{repo}/readme

Returns: base64-encoded README text.

WHY THIS REPLACES CodeBERT ON RAW CODE:
A good developer's README describes:
  - What problem they solved
  - Tech stack they used
  - Architecture decisions
  - How to run/deploy it
This is WHERE BGE-M3 runs — on README text, not source code.
One request. Rich, meaningful signal.
```

**Group 6 — SBOM / Dependency Graph (1 request per repo — parallel)**
```
GET /repos/{username}/{repo}/dependency-graph/sbom

Returns: Software Bill of Materials
{
  "packages": [
    { "name": "fastapi",    "version": "0.104.0" },
    { "name": "redis",      "version": "4.6.0"   },
    { "name": "celery",     "version": "5.3.0"   },
    { "name": "sqlalchemy", "version": "2.0.0"   }
  ]
}

WHY THIS IS BETTER THAN READING CODE:
Instead of reading 500 files to find "they use Redis",
one SBOM call tells us every library actually used.
"Candidate claims Redis experience" → is redis in SBOM? → CONFIRMED.
This is direct, machine-readable cross-validation.
```

**Group 7 — Events Feed (1 request, parallel with Groups 3-6)**
```
GET /users/{username}/events?per_page=100

Returns last 90 days of public activity:
  PushEvent          → active coding
  PullRequestEvent   → collaboration signal
  IssueCommentEvent  → community engagement
  ForkEvent          → what technologies interest them
```

### Request Budget Per Candidate
```
User profile:            1 request  (sequential)
Repo list (top 10):      1 request  (sequential)
Per repo × 10:
  Languages:            10 requests (parallel)
  Contributor stats:    20 requests (parallel)
  README:               10 requests (parallel)
  SBOM:                 10 requests (parallel)
Events feed:             1 request  (parallel with repo calls)
─────────────────────────────────────────────────────────
Total:                  ~53 requests per candidate

100 candidates = ~5,300 requests
1 PAT limit    = 5,000 req/hour  → 2 PATs needed for 100 candidates
Latency with asyncio fan-out: ~2–3 seconds per candidate
```

### Async Enrichment Implementation
```python
import asyncio
import httpx
from collections import defaultdict
import itertools, time, os

class GitHubPATPool:
    def __init__(self, tokens: list[str]):
        self.tokens = tokens
        self.usage = defaultdict(int)
        self.reset_time = defaultdict(float)
        self._cycle = itertools.cycle(tokens)

    def get_token(self) -> str:
        for _ in range(len(self.tokens)):
            token = next(self._cycle)
            if self.usage[token] < 4500:
                self.usage[token] += 1
                return token
            if time.time() > self.reset_time[token]:
                self.usage[token] = 0
                return token
        raise Exception("All PATs near rate limit. Retry in 1 hour.")

    def record_rate_limit_hit(self, token: str, reset_ts: float):
        self.reset_time[token] = reset_ts
        self.usage[token] = 5000

pat_pool = GitHubPATPool(tokens=[
    os.environ["GITHUB_PAT_1"],
    os.environ["GITHUB_PAT_2"],
])

async def github_request(url: str, client: httpx.AsyncClient, retries=3) -> dict:
    for attempt in range(retries):
        token = pat_pool.get_token()
        resp = await client.get(url, headers={"Authorization": f"Bearer {token}"})

        if resp.status_code == 200:
            return resp.json()
        if resp.status_code == 429:
            reset_at = float(resp.headers.get("X-RateLimit-Reset", time.time() + 3600))
            pat_pool.record_rate_limit_hit(token, reset_at)
            await asyncio.sleep(2 ** attempt)
        if resp.status_code == 202:
            await asyncio.sleep(3)  # stats being computed, retry
            continue
        if resp.status_code in [404, 451]:
            return None  # not found / blocked — skip gracefully
    return None  # all retries failed → UNVERIFIABLE

async def enrich_candidate(username: str, client: httpx.AsyncClient) -> dict:
    # Sequential: profile then repos
    profile = await github_request(f"/users/{username}", client)
    if not profile:
        return {"enrichment_status": "failed"}

    repos_raw = await github_request(
        f"/users/{username}/repos?sort=pushed&direction=desc&per_page=10", client
    )
    repos = [r for r in repos_raw if not r["fork"]]  # exclude pure forks

    if len(repos) < 3:
        return {"enrichment_status": "sparse"}

    # Parallel fan-out across all repos + events
    tasks = [github_request(f"/users/{username}/events?per_page=100", client)]
    for repo in repos:
        name = repo["name"]
        tasks += [
            github_request(f"/repos/{username}/{name}/languages", client),
            github_request(f"/repos/{username}/{name}/stats/contributors", client),
            github_request(f"/repos/{username}/{name}/stats/commit_activity", client),
            github_request(f"/repos/{username}/{name}/readme", client),
            github_request(f"/repos/{username}/{name}/dependency-graph/sbom", client),
        ]

    results = await asyncio.gather(*tasks, return_exceptions=True)
    return aggregate_github_signals(profile, repos, results)
```

### Sparse Profile Guard (Critical — Run Before Cross-Validation)
```python
def is_sparse_profile(github_signals: dict) -> bool:
    return (
        github_signals.get("original_repos", 0) < 3
        or github_signals.get("commits_last_90_days", 0) == 0
    )

# If sparse:
#   → enrichment_status = "sparse"
#   → ALL claims → UNVERIFIABLE
#   → Skip cross-validation entirely
#   → NEVER mark as CONTRADICTED
#   → Reason: sparse profiles cannot reliably contradict claims.
#              Treating absence of activity as contradiction produces
#              false negatives and is ethically indefensible.
```

---

## 10. Embedding Strategy — BGE-M3 & pgvector

### Why BGE-M3 Over Standard sentence-transformers

| | all-MiniLM-L6-v2 (standard) | BGE-M3 |
|---|---|---|
| Context window | 256 tokens (cuts long resumes) | **8,192 tokens** (entire resume fits) |
| Similarity type | Dense only | **Dense + Sparse + ColBERT (3-in-1)** |
| Technical domain | General internet text | Strong on technical/code content |
| Tunable | No | Yes — fine-tune on your own job-resume pairs |
| Result accuracy | Baseline | 10–30% better on specialised domains |

### BGE-M3 Hybrid Score — The Three Signals

**Dense Score** (semantic meaning)
```
"distributed systems experience" ↔ "microservices architecture at scale"
Understands meaning even when exact words differ.
```

**Sparse Score** (exact keyword matching, like BM25)
```
"Redis" ↔ "Redis"
Critical for tech stacks — "Python" must match "Python", not just "programming language"
```

**ColBERT Score** (token-level fine-grained matching)
```
Matches at individual token level.
Better at partial matches: "FastAPI" matching "async Python web framework FastAPI"
```

### Hybrid Score Formula
```
hybrid_score = (0.4 × dense_score) + (0.3 × sparse_score) + (0.3 × colbert_score)

Weights are role-type adjustable:
  Technical roles:     upweight sparse (0.4) → exact tech stack matters
  Non-technical roles: upweight dense (0.5)  → semantic soft skills matter
```

### Where BGE-M3 Runs (NOT on raw code)
```
SOURCE 1 — Resume chunks (from Chain 2 output)
  Each skill block, each work experience entry, each project description
  → embedded separately
  → best-matching chunk per JD criterion found via pgvector query

SOURCE 2 — README corpus (top 5 repos concatenated)
  "A distributed task queue built with Python, Celery and Redis.
   Handles 50k jobs/hour with priority queuing and dead letter support."
  → embedded → compared against JD criteria
  → answers: "Does what they BUILT match what the JD requires?"

SOURCE 3 — SBOM dependency stack (all unique packages across repos)
  "fastapi, redis, celery, sqlalchemy, pytest, docker, alembic, pydantic"
  → embedded as a single technology fingerprint
  → compared against JD hard requirements
  → answers: "Does what they ACTUALLY USED match what JD requires?"
```

### pgvector Implementation
```sql
-- Enable extension (already on Supabase free tier)
CREATE EXTENSION IF NOT EXISTS vector;

-- Store JD criterion embeddings
CREATE TABLE jd_embeddings (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    job_id      UUID REFERENCES jobs(id),
    tenant_id   UUID NOT NULL,
    criterion   TEXT NOT NULL,
    embedding   vector(1024)  -- BGE-M3 output dimension
);

-- Store resume chunk embeddings
CREATE TABLE resume_embeddings (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    candidate_id    UUID REFERENCES candidates(id),
    tenant_id       UUID NOT NULL,
    chunk_type      TEXT,  -- 'skill' | 'experience' | 'project' | 'readme' | 'sbom'
    chunk_text      TEXT,
    embedding       vector(1024)
);

-- Cosine similarity query (base_score computation)
SELECT
    chunk_text,
    1 - (embedding <=> $1::vector) AS cosine_similarity
FROM resume_embeddings
WHERE candidate_id = $2
ORDER BY cosine_similarity DESC
LIMIT 1;
-- Returns: base_score for this JD criterion
```

---

## 11. Cross-Validation Engine

Pure deterministic Python logic. No LLM involved. Every decision is rule-based and auditable.

### Validation Logic Per Claim

```python
def cross_validate_claim(
    claim: SkillClaim,
    github_signals: dict
) -> ValidationResult:

    language_profile = github_signals.get("language_profile", {})
    sbom_packages    = github_signals.get("dependency_stack", [])
    account_age_yrs  = github_signals.get("account_age_years", 0)

    skill_lower = claim.name.lower()

    # Check language profile (for programming languages)
    if skill_lower in language_profile:
        lang_data = language_profile[skill_lower]
        github_years = (datetime.now() - lang_data["first_repo_date"]).days / 365

        if claim.claimed_years and github_years < (claim.claimed_years * 0.5):
            return ValidationResult(
                state="CONTRADICTED",
                multiplier=0.4,
                evidence=(
                    f"Candidate claims {claim.claimed_years}yr {claim.name} experience. "
                    f"GitHub shows first {claim.name} commit "
                    f"{github_years:.1f} years ago across "
                    f"{lang_data['repo_count']} repositories."
                )
            )
        return ValidationResult(
            state="CONFIRMED",
            multiplier=1.2,
            evidence=(
                f"{claim.name} confirmed: {lang_data['repo_count']} repos, "
                f"{lang_data['bytes']:,} bytes, "
                f"first commit {github_years:.1f} years ago."
            )
        )

    # Check SBOM packages (for frameworks, libraries, tools)
    sbom_lower = [pkg.lower() for pkg in sbom_packages]
    if skill_lower in sbom_lower or any(skill_lower in pkg for pkg in sbom_lower):
        return ValidationResult(
            state="CONFIRMED",
            multiplier=1.2,
            evidence=f"{claim.name} found in dependency graph across repos."
        )

    # Not found anywhere
    return ValidationResult(
        state="UNVERIFIABLE",
        multiplier=0.8,
        evidence=f"No GitHub data found to confirm or deny {claim.name} claim."
    )
```

### Multiplier Summary
```
CONFIRMED    → × 1.2  (GitHub actively supports the claim)
CONTRADICTED → × 0.4  (GitHub data contradicts — flagged with evidence)
UNVERIFIABLE → × 0.8  (No data either way — conservative, never a penalty)
NO_GITHUB    → × 0.8  (Same as UNVERIFIABLE — absence is never negative)
SPARSE       → × 0.8  (Profile too thin to validate — same treatment)
```

---

## 12. Scoring Formula

Fully deterministic. No LLM call. Same input always produces same output.

```
Per-criterion score:

  base_score     = BGE-M3 hybrid cosine similarity
                   (JD criterion embedding ↔ best-matching resume chunk embedding)
                   range: 0.0 – 1.0

  adjusted_score = base_score × validation_multiplier

  Multipliers:
    CONFIRMED    → × 1.2   (capped at 1.0 for aggregate calculation)
    UNVERIFIABLE → × 0.8
    CONTRADICTED → × 0.4
    NO_GITHUB    → × 0.8
    SPARSE       → × 0.8

  aggregate_score = weighted average of per-criterion adjusted_scores
                    using job-level weights (editable by hiring manager,
                    stored in jobs.scoring_weights JSONB)

Final score incorporates 4 signal sources:
  final_score = (
      bge_m3_hybrid_score      × 0.35   # semantic JD-resume match
    + github_relevance_score   × 0.30   # README + SBOM match to JD
    + years_experience_score   × 0.20   # hard requirement match
    + activity_recency_score   × 0.15   # recent GitHub contribution pattern
  ) × validation_multiplier
```

### Score Transparency (Non-Negotiable)
Every score is accompanied by:
- Criterion name
- Claim text from resume
- Validation state (CONFIRMED / CONTRADICTED / UNVERIFIABLE)
- Evidence string (especially for CONTRADICTED)
- Base score, multiplier applied, adjusted score
- Which data source produced the validation state

No black-box numbers anywhere in the product.

---

## 13. LLM Reasoning Layer — Chain 3A

Runs AFTER all candidates are scored. Receives the full candidate pool as context. This is where deterministic math becomes human-readable intelligence.

### What Chain 3A Receives Per Candidate

```python
reasoning_input = {
    "jd_criteria": {
        "role_title":        "Senior Backend Engineer",
        "seniority":         "senior",
        "hard_requirements": [
            {"skill": "Python",        "min_years": 4, "weight": 0.35},
            {"skill": "System Design", "min_years": 3, "weight": 0.30},
            {"skill": "AWS",           "min_years": 2, "weight": 0.20},
            {"skill": "Redis",         "min_years": 1, "weight": 0.15},
        ]
    },
    "scores": {
        "aggregate_score": 0.81,
        "rank":            3,
        "total_candidates": 24,
        "per_criterion": [
            {
                "criterion":        "Python",
                "validation_state": "CONFIRMED",
                "base_score":       0.92,
                "multiplier":       1.2,
                "adjusted_score":   1.0,
                "evidence":         "6 Python repos, first commit 4.1yr ago, 142k bytes"
            },
            {
                "criterion":        "AWS",
                "validation_state": "CONTRADICTED",
                "base_score":       0.71,
                "multiplier":       0.4,
                "adjusted_score":   0.28,
                "evidence":         "Claims 3yr AWS. SBOM: zero cloud libraries across all 10 repos."
            }
        ]
    },
    "github_signals": {
        "account_age_years":     5.2,
        "original_repos":        14,
        "stars_best_repo":       2100,
        "prs_merged_total":      47,
        "commits_last_90_days":  83,
        "top_languages":         ["Python", "Go"],
        "dependency_stack":      ["fastapi", "celery", "redis", "sqlalchemy", "pytest"],
    },
    "pool_stats": {
        "mean_score": 0.67,
        "top_score":  0.91,
        "candidate_rank": 3
    }
}
```

### The Universal Standardised Prompt

Stored in `/prompts/v1/chain_3a_reasoning.txt`. Never changes per candidate — only the data input changes.

```
SYSTEM:
You are a senior hiring intelligence analyst. Your job is to produce
a concise, evidence-based reasoning summary for a candidate being
evaluated for a role.

You receive structured data computed by a deterministic pipeline —
scores, GitHub signals, and validation states. Your task is to
interpret what the numbers mean, surface what stands out,
and tell the hiring manager what to do next.

STRICT OUTPUT FORMAT (4 sections, max 200 words total):

STANDOUT_SIGNALS:
  1-3 genuine signals the numeric score alone doesn't capture.
  Base ONLY on provided evidence. If nothing stands out, say so.

CONCERNS:
  1-2 specific things worth probing in the interview.
  Frame as questions to explore — never as verdicts.

POOL_CONTEXT:
  One sentence: where this candidate sits and why.

RECOMMENDATION:
  Exactly one of: "Prioritise" | "Consider" | "Probe Before Deciding"
  + one-line reason grounded in evidence.

RULES:
  - Never reference absence of GitHub as negative
  - Never invent signals not in the data provided
  - Never say "reject" — humans always decide that
  - CONTRADICTED states must appear in CONCERNS, not STANDOUT_SIGNALS
  - Every claim must cite the evidence provided
```

### Example Chain 3A Output
```
STANDOUT_SIGNALS:
1. Best repo has 2,100 stars — real-world adoption, not just portfolio work.
2. 47 merged PRs across external repos signals production collaboration
   beyond personal projects.
3. Dependency stack (fastapi, celery, redis, sqlalchemy) directly mirrors
   the role's async/queue architecture requirements.

CONCERNS:
1. AWS claim (3yr) contradicted — zero cloud libraries in SBOM across 10 repos.
   Probe: "Walk me through a production AWS architecture you owned end to end."
2. No system design evidence visible at repo level — all projects are service-scale.
   Probe: "Describe the most complex architecture decision you've made."

POOL_CONTEXT:
Ranks 3rd of 24 — confirmed Python depth and repo quality pull above the pool
mean (0.67) despite the unverified AWS claim dragging the aggregate.

RECOMMENDATION:
Prioritise — GitHub quality and community traction are rare at this seniority;
the AWS gap is probeable, not disqualifying.
```

---

## 14. Interview Question Generation — Chain 3B

### Round 1 — Initial Screening Questions

Grounded in Chain 3A reasoning + validation states. Every question references actual evidence.

```
WITHOUT Chain 3A grounding:
  "Tell me about your AWS experience."  ← generic, useless

WITH Chain 3A grounding:
  "You've listed 3 years of AWS experience but your GitHub shows zero
   cloud infrastructure libraries across all 10 of your most recent repos.
   Can you walk me through a specific production AWS system you built and
   owned — what did the architecture look like and what would you change?"
  ← specific, grounded, impossible to blag
```

### Round 2 — Post-Interview Follow-Up Questions (Post-MVP)

After Chain 4 standardises round 1 feedback, Chain 3B generates a new question set informed by what round 1 revealed:

```python
followup_input = {
    "original_questions_asked":  [...],
    "interviewer_feedback":      standardised_feedback,
    "screening_validation_states": original_scores,
    "confirmed_gaps":   [
        "AWS: confirmed as weak — EC2 only, no infra ownership",
        "System Design: moderate — needs deeper probe at senior bar"
    ],
    "confirmed_strengths": [
        "Python: fully substantiated",
        "Redis/async: fully substantiated"
    ]
}
# Chain 3B generates targeted round 2 questions based on
# what was actually discovered, not what was theorised
```

---

## 15. Post-Interview Feedback & Chain 4

### The Flow

```
Interview completes
      ↓
Interviewer writes free-text notes in scorecard UI
(e.g., "Rahul solid on Python, knows Redis well. AWS shaky —
        EC2 basics only, not real infra. System design decent
        but not senior level. Would hire as mid not senior.")
      ↓
Chain 4 (Gemini 2.5 Flash) standardises → Pydantic output
      ↓
StandardisedFeedback stored in InterviewOutcome table
      ↓
screening_accuracy computed:
  Was the CONTRADICTED flag correct? (AWS → confirmed weak)
  Was the aggregate score accurate? (0.81 → hired as mid)
      ↓
Data feeds learning loop (post-MVP, gated at N ≥ 30)
      ↓
If second round needed:
  Chain 3B generates targeted follow-up questions
  using confirmed gaps from round 1
```

### Learning Loop Activation Gate
```
Learning loop is OFF until:
  N ≥ 30 completed hire decisions per role_type per tenant

Why: Below 30 outcomes, signal-to-noise is too low.
     Recalibration on insufficient data produces worse scores, not better.

Communicated clearly in the product:
  "Your scoring model will begin personalising after 30 completed hires."
  Progress shown in dashboard: "12/30 outcomes collected"
```

---

## 16. Concurrency, Rate Limiting & Multi-User Architecture

### Three Levels of Concurrency

**Level 1 — Within One Candidate (asyncio fan-out)**
```python
# All repo-level calls fire simultaneously after profile + repo list
# asyncio.gather runs all tasks concurrently
results = await asyncio.gather(*all_repo_tasks, return_exceptions=True)
# ~2-3 seconds per candidate regardless of repo count
```

**Level 2 — Across Candidates (LangGraph max_concurrency)**
```python
config = {
    "max_concurrency": 10,   # max 10 candidate subgraphs simultaneously
    # LangGraph's built-in equivalent of asyncio.Semaphore
    # 10 candidates × 53 requests = 530 concurrent GitHub requests max
    # Well within GitHub's burst tolerance
}
await compiled_job_graph.ainvoke(inputs, config=config)
```

**Level 3 — Across Hiring Managers (FastAPI async)**
```python
# Multiple HMs screening simultaneously = multiple background tasks
# FastAPI's async event loop handles this natively at MVP volumes
# No Redis/Celery needed until ~50 concurrent candidates/hour

@app.post("/jobs/{job_id}/screen")
async def start_screening(job_id: str, user = Depends(get_current_user)):
    await supabase.table("jobs").update({"status": "queued"}).eq("id", job_id)
    background_tasks.add_task(run_job_graph, job_id, user["tenant_id"])
    return {"status": "queued", "job_id": job_id}  # returns immediately
```

### Rate Limit Handling — PAT Pool
```
MVP (1 PAT):         5,000 req/hr → ~94 candidates/hr
Growth (2 PATs):    10,000 req/hr → ~188 candidates/hr
Scale (3 PATs):     15,000 req/hr → ~283 candidates/hr

PAT rotation: round-robin, tracks usage per token
On 429:      exponential backoff (1s, 2s, 4s), mark token as exhausted
On 202:      stats being computed → retry after 3 seconds
On 404/451:  skip gracefully → UNVERIFIABLE
```

### GitHub API Failure Handling
```
If GitHub API down or all PATs exhausted:
  → enrichment_status = "failed"
  → ALL claims → UNVERIFIABLE (NEVER CONTRADICTED on API failure)
  → Score on resume-only basis (multiplier = 0.8)
  → UI: "⚠ GitHub enrichment unavailable — scored on resume only. Retry?"

If profile sparse (original_repos < 3 OR commits_last_90_days == 0):
  → enrichment_status = "sparse"
  → ALL claims → UNVERIFIABLE, cross-validation skipped
  → UI: "GitHub profile sparse — cross-validation skipped, resume-only scoring"
```

---

## 17. Multi-Tenant & Multi-Hiring-Manager Design

### For MVP (Single Company — Wednesday Solutions)

Multiple hiring managers within one company, all sharing the same tenant:

```
Wednesday Solutions (tenant_id = "wednesday_abc")
  └── Hiring Manager 1 (role: admin)    → sees ALL jobs
        ├── Job: Senior Backend Engineer
        └── Job: DevOps Lead
  └── Hiring Manager 2 (role: member)   → sees OWN jobs only
        └── Job: Frontend Developer
  └── Hiring Manager 3 (role: member)   → sees OWN jobs only
        └── Job: Data Analyst

All share: same Supabase tenant, same PAT budget, same RLS isolation
```

### JWT Payload Per User
```python
{
    "user_id":   "hm_123",
    "tenant_id": "wednesday_abc",
    "role":      "member"   # or "admin"
}
```

### Role-Based Job Access
```python
async def list_jobs(user = Depends(get_current_user)):
    query = supabase.table("jobs").select("*")

    if user["role"] == "member":
        query = query.eq("created_by", user["user_id"])
    # admins skip the filter — see all jobs
    # RLS still auto-filters by tenant_id at DB layer

    return query.execute()
```

### Supabase RLS — Tenant Isolation at Database Layer
```sql
-- Applied to EVERY table — candidates, jobs, scores, events
CREATE POLICY tenant_isolation ON candidates
    USING (tenant_id = (auth.jwt() ->> 'tenant_id')::uuid);

-- Application code never needs to add WHERE tenant_id = ...
-- Supabase adds it automatically on every query
-- Even a bug in application code cannot leak cross-tenant data
```

### Post-MVP: Fair Queue (Multiple Companies)
```python
# When second company onboards, add fair queue to prevent
# Company A (500 candidates) from starving Company B (20 candidates)

TENANT_CONCURRENCY_LIMIT = 2  # max 2 concurrent workers per company

# Each company gets 2 workers regardless of queue depth
# Company A's 500 candidates take longer, but Company B's 20
# are not blocked — they get their 2 workers immediately
```

---

## 18. Data Model

```
Tenant
├── id (UUID)
├── name
├── settings{}
└── default_scoring_weights{}   ← per role_type defaults

Job (per Tenant)
├── id, tenant_id
├── title, raw_jd
├── extracted_criteria[]        ← Chain 1 output (JSONB)
├── scoring_weights{}           ← per-job override (JSONB)
├── prompt_version              ← "v1", "v2" — for reproducibility
├── status                      ← queued | processing | complete | failed
├── progress                    ← 0–100 (drives Realtime progress bar)
├── apply_url                   ← /apply/{job_id}
├── created_by                  ← hiring_manager user_id
└── created_at

Candidate (per Job)
├── id, job_id, tenant_id
├── name, email
├── github_url                  ← nullable (opt-in only)
├── resume_url                  ← stored file reference (Supabase Storage)
├── parsed_claims{}             ← Chain 2 output (JSONB)
├── github_signals{}            ← enrichment output (JSONB)
├── enrichment_status           ← completed | failed | no_github | sparse
├── embeddings_stored           ← bool (embeddings in pgvector tables)
├── scores{}                    ← per-criterion breakdown (JSONB)
├── aggregate_score             ← float (for sorting)
├── rank                        ← integer (computed after all scored)
├── interview_questions[]       ← Chain 3B output (JSONB)
├── reasoning{}                 ← Chain 3A output (JSONB)
├── parse_status                ← parsed | manual_review_required | failed
└── consent_given_at            ← timestamp (DPDP compliance)

ScoringEvent (immutable audit trail — never updated, only inserted)
├── id, candidate_id, tenant_id
├── criterion
├── claim_text
├── evidence_text
├── validation_state            ← CONFIRMED | CONTRADICTED | UNVERIFIABLE
├── base_score, multiplier, adjusted_score
├── embedding_source            ← resume_chunk | readme | sbom
└── created_at

InterviewOutcome (Post-MVP)
├── candidate_id, job_id, tenant_id
├── raw_feedback                ← interviewer's original text
├── structured_feedback{}       ← Chain 4 output (JSONB)
├── hire_decision
├── seniority_match
├── screening_accuracy{}
├── interviewer_id
└── created_at

TenantSignalCalibration (Post-MVP — learning loop)
├── tenant_id, role_type
├── criterion_predictive_weights{}
├── calibrated_at
└── sample_size                 ← gated: only activates at N ≥ 30
```

---

## 19. API Design

### Core Endpoints

```
POST   /jobs                          Create new job, trigger Chain 1
GET    /jobs                          List jobs (role-filtered)
GET    /jobs/{job_id}                 Job detail + progress
PATCH  /jobs/{job_id}/criteria        Update extracted criteria + weights
POST   /jobs/{job_id}/screen          Start screening pipeline (returns 202)
DELETE /jobs/{job_id}                 Archive job

POST   /jobs/{job_id}/candidates/bulk Upload batch of resumes
GET    /jobs/{job_id}/candidates      Ranked candidate list
GET    /jobs/{job_id}/candidates/{id} Full candidate detail

GET    /apply/{job_id}                Public — candidate application form
POST   /apply/{job_id}                Public — candidate submission

POST   /candidates/{id}/questions/regenerate   Regenerate Chain 3B
POST   /candidates/{id}/outcome        Submit post-interview feedback (post-MVP)

GET    /tenants/me                     Current tenant settings
PATCH  /tenants/me/weights             Update default scoring weights
```

### FastAPI Dependency Injection
```python
# Applied to every protected route
async def get_current_user(token: str = Depends(oauth2_scheme)):
    payload = supabase.auth.get_user(token)
    return {
        "user_id":   payload.user.id,
        "tenant_id": payload.user.user_metadata["tenant_id"],
        "role":      payload.user.user_metadata["role"]
    }

# Supabase client scoped to tenant
async def get_tenant_db(user = Depends(get_current_user)):
    return supabase.with_auth(user["token"])
    # All queries via this client auto-filtered by RLS
```

---

## 20. Frontend Architecture

### Tech: Next.js 14 (App Router) + Supabase JS Client

### Key Screens — MVP

**Screen 1 — Job Creation**
- JD text area → paste raw JD
- "Analyse JD" → calls Chain 1 → shows extracted criteria
- Editable weight sliders per criterion
- "Start Screening" CTA

**Screen 2 — Candidate Intake**
- Tab 1: Bulk PDF/DOCX upload with drag-and-drop
- Tab 2: Copy shareable `/apply/{job_id}` link
- Live upload progress per file

**Screen 3 — Pipeline Progress**
- Live progress bar via Supabase Realtime WebSocket
- Named step display: "Parsing resumes... GitHub enrichment... Scoring..."
- No manual refresh ever needed

**Screen 4 — Ranked Pipeline View**
- Candidate list sorted by aggregate score
- Per candidate: name, score, rank, top flag (CONTRADICTED count), recommendation badge
- Filter by: Prioritise / Consider / Probe Before Deciding
- Enrichment status indicator: ✓ GitHub / ⚠ Sparse / — No GitHub

**Screen 5 — Candidate Detail**
- Full parsed claims
- Per-criterion score breakdown with validation state + evidence string
- GitHub signals panel (stars, activity, dependency stack)
- Chain 3A reasoning summary (standout signals, concerns, recommendation)
- Interview questions tab (verification / depth / gap) with rationale + red flags
- Copy-to-clipboard for full question set (ready for calendar invite)

**Post-MVP Screens**
- Screen 6: Scorecard — post-interview feedback input
- Screen 7: Insights — score accuracy, signal prediction rates

### Design Principles
- Every score shows its reason — no black box numbers anywhere
- Validation states are visually distinct: CONFIRMED (green), CONTRADICTED (red + evidence), UNVERIFIABLE (grey)
- Language always frames as "what to probe" — never "reject this candidate"
- Interview questions, rationale, and guidance are copy-paste ready for calendar invites
- All failure states named and visible — no silent empty rows

---

## 21. Realtime Progress Updates

Supabase Realtime pushes WebSocket events to the frontend on every job progress update. No polling. No manual refresh. ~30 minutes to implement.

### Progress Map
```python
progress_steps = {
    "extract_jd_criteria":    10,
    "load_candidates":        15,
    "parse_resume":           30,  # averaged across all candidates
    "github_enrichment":      55,
    "embed_resume":           60,
    "cross_validate":         70,
    "score_candidate":        80,
    "generate_questions":     90,
    "rank_and_reason":        95,
    "write_final_ranking":   100,
}
```

### LangGraph Streaming Hook
```python
async def run_job_graph(job_id: str, tenant_id: str):
    async for event in compiled_job_graph.astream_events(
        {"job_id": job_id, "tenant_id": tenant_id},
        config={"configurable": {"thread_id": job_id}},
        version="v2"
    ):
        node_name = event.get("name")
        if node_name in progress_steps:
            await supabase.table("jobs").update({
                "progress":     progress_steps[node_name],
                "current_step": node_name
            }).eq("id", job_id)
            # Supabase Realtime auto-pushes this update to subscribed frontend
```

### Frontend Subscription
```typescript
// Subscribe once when pipeline starts
const channel = supabase
  .channel(`job:${jobId}`)
  .on('postgres_changes', {
    event:  'UPDATE',
    schema: 'public',
    table:  'jobs',
    filter: `id=eq.${jobId}`
  }, (payload) => {
    setProgress(payload.new.progress)
    setCurrentStep(payload.new.current_step)
  })
  .subscribe()
```

---

## 22. Error Handling Strategy

All failure states must be visible in the UI. Silent failures that cause a hiring manager to think a candidate wasn't processed are a product-level defect.

| Failure | Handling | UI State |
|---|---|---|
| GitHub API down / rate limit | enrichment_status = "failed", all claims → UNVERIFIABLE, resume-only score | "⚠ GitHub enrichment unavailable — scored on resume only. Retry?" |
| Sparse GitHub profile | enrichment_status = "sparse", all UNVERIFIABLE, skip validation | "GitHub profile sparse — cross-validation skipped" |
| LLM Chain 1 failure | Retry 3× with exponential backoff. If all fail: job creation fails | "⚠ Could not extract JD criteria. Please retry." |
| LLM Chain 2 failure | Retry 3×. If all fail: parse_status = "manual_review_required" | "⚠ Could not parse resume — manual review needed" |
| LLM Chain 3A/3B failure | Retry 3×. If all fail: candidate retains score, questions = null | "Interview questions unavailable — click to regenerate" |
| Resume corrupt / image-only | parse_status = "manual_review_required", never silently dropped | "⚠ Could not parse resume — manual review needed" |
| FastAPI BackgroundTask crash | Job retains last progress in Supabase (checkpointed), stalled after >5min no update | "⚠ Screening stalled — click to retry from last checkpoint" |

### LangGraph Retry Configuration
```python
from langchain_core.globals import set_llm_cache

# LangChain/LangGraph built-in retry with exponential backoff
llm_gemini = ChatGoogleGenerativeAI(
    model="gemini-2.5-flash",
    max_retries=3,        # retry 3× on failure
    request_timeout=30    # fail fast rather than hang
)
```

---

## 23. MLflow — Observability & Learning Loop

### Activation Gate
MLflow tracking starts at Day 1 but dashboards and recalibration are only meaningful after N ≥ 30 completed hire outcomes per role type per tenant.

### What MLflow Tracks

**Experiment 1 — Prompt Performance**
```python
with mlflow.start_run(run_name=f"chain_{chain_name}_{job_id}"):
    mlflow.log_params({
        "chain_name":      chain_name,
        "model_used":      model_name,
        "prompt_version":  os.environ["PROMPT_VERSION"],
        "tenant_id":       tenant_id,
        "role_type":       role_type,
    })
    mlflow.log_metrics({
        "parse_success_rate":   success_count / total,
        "avg_latency_ms":       avg_latency,
        "pydantic_parse_errors": error_count,
        "token_usage":          token_count,
    })
```

**Experiment 2 — Scoring Accuracy (per tenant)**
```python
# Logged when Chain 4 feedback is standardised
mlflow.log_metrics({
    "screening_score_accuracy":      1 if accurate else 0,
    "contradicted_flag_accuracy":    1 if flag_confirmed else 0,
    "false_positive_rate":           fp / total_flagged,
    "aggregate_score_hire_correlation": correlation_coefficient,
})
```

**Experiment 3 — GitHub Enrichment Quality**
```python
mlflow.log_metrics({
    "enrichment_completed_pct": completed / total,
    "enrichment_sparse_pct":    sparse / total,
    "enrichment_failed_pct":    failed / total,
    "contradiction_confirmation_rate": confirmed_contradictions / total_contradicted,
})
```

### Post-MVP: Learning Loop Recalibration
```
At N ≥ 30 outcomes per role type per tenant:
  1. Analyse which criterion_weights correlated with hire decisions
  2. Update TenantSignalCalibration.criterion_predictive_weights
  3. New jobs of the same role type use updated weights as defaults
  4. Hiring manager still sees and can override weights
  5. MLflow tracks weight drift over time
```

---

## 24. Docker Setup

### Directory Structure
```
project/
├── backend/
│   ├── Dockerfile
│   ├── requirements.txt
│   ├── main.py
│   ├── config/
│   │   └── models.py
│   ├── graphs/
│   │   ├── job_graph.py
│   │   └── candidate_graph.py
│   ├── nodes/
│   │   ├── parse_resume.py
│   │   ├── github_enrichment.py
│   │   ├── embed_resume.py
│   │   ├── cross_validate.py
│   │   ├── score_candidate.py
│   │   ├── generate_questions.py
│   │   └── rank_and_reason.py
│   ├── chains/
│   │   ├── chain_1_jd.py
│   │   ├── chain_2_resume.py
│   │   ├── chain_3a_reasoning.py
│   │   ├── chain_3b_questions.py
│   │   └── chain_4_feedback.py
│   └── prompts/
│       └── v1/
│           ├── chain_1_jd_extraction.txt
│           ├── chain_2_resume_parsing.txt
│           ├── chain_3a_reasoning.txt
│           ├── chain_3b_question_generation.txt
│           └── chain_4_feedback_standardisation.txt
├── frontend/
│   ├── Dockerfile
│   └── (Next.js app)
├── docker-compose.yml
└── .env.example
```

### Backend Dockerfile
```dockerfile
FROM python:3.12-slim

WORKDIR /app

# System dependencies for PyMuPDF
RUN apt-get update && apt-get install -y \
    libmupdf-dev gcc curl && \
    rm -rf /var/lib/apt/lists/*

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

# Download BGE-M3 model at BUILD TIME — baked into image
# Prevents slow cold starts from downloading on first request
RUN python -c "
from FlagEmbedding import BGEM3FlagModel
BGEM3FlagModel('BAAI/bge-m3', use_fp16=True)
print('BGE-M3 downloaded successfully')
"

COPY . .

# Prompt files versioned inside image
COPY prompts/ /app/prompts/

EXPOSE 8000

CMD ["uvicorn", "main:app", "--host", "0.0.0.0", "--port", "8000", "--workers", "1"]
```

### requirements.txt (Backend)
```
fastapi==0.115.0
uvicorn==0.30.0
httpx==0.27.0
pydantic==2.8.0

# LangGraph + LLM providers
langgraph==0.2.0
langchain-google-genai==2.0.0
langchain-groq==0.2.0

# Resume parsing
pymupdf4llm==0.0.17
python-docx==1.1.0

# Embeddings
FlagEmbedding==1.3.0    # BGE-M3

# Database
supabase==2.7.0

# Observability
mlflow==2.16.0

# Utilities
python-multipart==0.0.9
python-dotenv==1.0.0
```

### docker-compose.yml (Local Development)
```yaml
version: "3.9"

services:
  backend:
    build: ./backend
    ports:
      - "8000:8000"
    environment:
      - GEMINI_API_KEY=${GEMINI_API_KEY}
      - GROQ_API_KEY=${GROQ_API_KEY}
      - GITHUB_PAT_1=${GITHUB_PAT_1}
      - GITHUB_PAT_2=${GITHUB_PAT_2}
      - SUPABASE_URL=${SUPABASE_URL}
      - SUPABASE_KEY=${SUPABASE_KEY}
      - SUPABASE_DB_URL=${SUPABASE_DB_URL}
      - PROMPT_VERSION=v1
      - MLFLOW_TRACKING_URI=http://mlflow:5000
    volumes:
      - ./backend/prompts:/app/prompts  # hot-reload prompts in dev
    depends_on:
      - mlflow

  frontend:
    build: ./frontend
    ports:
      - "3000:3000"
    environment:
      - NEXT_PUBLIC_SUPABASE_URL=${NEXT_PUBLIC_SUPABASE_URL}
      - NEXT_PUBLIC_SUPABASE_ANON_KEY=${NEXT_PUBLIC_SUPABASE_ANON_KEY}
      - NEXT_PUBLIC_API_URL=http://backend:8000

  mlflow:
    image: ghcr.io/mlflow/mlflow:latest
    ports:
      - "5000:5000"
    command: mlflow server --host 0.0.0.0 --backend-store-uri /mlflow/mlruns
    volumes:
      - mlflow_data:/mlflow

volumes:
  mlflow_data:
```

### .env.example
```bash
# LLM API Keys (both free, no credit card)
GEMINI_API_KEY=            # from aistudio.google.com
GROQ_API_KEY=              # from console.groq.com

# GitHub PATs (free, just needs a GitHub account)
GITHUB_PAT_1=              # from github.com/settings/tokens
GITHUB_PAT_2=              # second PAT for rate limit headroom

# Supabase (free tier)
SUPABASE_URL=              # from supabase.com project settings
SUPABASE_KEY=              # service role key
SUPABASE_DB_URL=           # direct postgres connection string
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_ANON_KEY=

# Prompt versioning
PROMPT_VERSION=v1
```

---

## 25. CD Pipeline — GitHub Actions

### Pipeline Overview
```
Push to any branch  → run tests
Push to main        → tests → deploy backend to Render → frontend auto-deploys via Vercel
Changes to prompts/ → auto-bump PROMPT_VERSION env var
```

### .github/workflows/deploy.yml
```yaml
name: Test and Deploy

on:
  push:
    branches: [main, develop]
  pull_request:
    branches: [main]

jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4

      - name: Set up Python 3.12
        uses: actions/setup-python@v5
        with:
          python-version: "3.12"

      - name: Install dependencies
        run: |
          pip install -r backend/requirements.txt

      - name: Run unit tests
        run: |
          cd backend
          pytest tests/ -v --tb=short

      - name: Test Pydantic output schemas
        # Ensures all 4 chains parse correctly
        run: |
          cd backend
          python tests/test_chain_schemas.py

      - name: Test cross-validation logic
        run: |
          cd backend
          pytest tests/test_cross_validation.py -v

      - name: Test scoring formula
        run: |
          cd backend
          pytest tests/test_scoring.py -v

  deploy-backend:
    needs: test
    runs-on: ubuntu-latest
    if: github.ref == 'refs/heads/main'
    steps:
      - uses: actions/checkout@v4

      - name: Deploy to Render
        run: |
          curl -X POST "${{ secrets.RENDER_DEPLOY_HOOK_URL }}"

  bump-prompt-version:
    needs: test
    runs-on: ubuntu-latest
    if: |
      github.ref == 'refs/heads/main' &&
      contains(join(github.event.commits.*.modified, ' '), 'prompts/')
    steps:
      - name: Update PROMPT_VERSION on Render
        run: |
          NEW_VERSION="v${{ github.run_number }}"
          curl -X PATCH \
            "https://api.render.com/v1/services/${{ secrets.RENDER_SERVICE_ID }}/env-vars" \
            -H "Authorization: Bearer ${{ secrets.RENDER_API_KEY }}" \
            -H "Content-Type: application/json" \
            -d "[{\"key\": \"PROMPT_VERSION\", \"value\": \"${NEW_VERSION}\"}]"
          echo "Prompt version bumped to ${NEW_VERSION}"

  notify-failure:
    needs: [test, deploy-backend]
    runs-on: ubuntu-latest
    if: failure()
    steps:
      - name: Notify on failure
        run: echo "Pipeline failed — check Actions tab"
        # Hook in Slack/email notification here when needed
```

---

## 26. Infrastructure — Free Tier MVP Stack

All services used at MVP are free with no credit card required.

| Service | Free Tier Details | Purpose |
|---|---|---|
| **Vercel** | Unlimited projects, 100GB bandwidth/month | Next.js frontend hosting |
| **Render** | 1 free web service (cold starts after inactivity) | FastAPI backend |
| **Supabase** | 500MB DB, pgvector, Realtime, Auth, 1GB Storage | Database + everything |
| **Google AI Studio** | 1,500 req/day, 1M tokens/min on Gemini 2.5 Flash | LLM (Chains 1, 2, 4) |
| **Groq** | 14,400 req/day on GPT-OSS 120B | LLM (Chains 3A, 3B) |
| **GitHub PAT** | 5,000 req/hr per token | GitHub enrichment |
| **MLflow** | Self-hosted in Docker container | Observability |

**Total monthly cost at MVP: $0**

### Render Free Tier Caveat
- Cold starts (~50 seconds) after 15 minutes of inactivity
- Acceptable at Wednesday's internal volume (20–40 hires/year)
- Upgrade to $7/month paid plan if cold starts become painful
- Supabase free tier pauses after 1 week of project inactivity — log in to keep alive

### Post-MVP Upgrade Path (When External Customers Onboard)
```
Render       → Render paid ($7/mo) or Railway ($5/mo)
Supabase     → Supabase Pro ($25/mo) — removes pause, more storage
GCP $300     → Use credits for Cloud Run at this stage
               (credits cover ~6 months of moderate Cloud Run usage)
Redis        → Upstash free tier → Upstash paid when Celery needed
```

---

## 27. Security & Compliance

### DPDP Act 2023 (India) Compliance
- **Explicit consent** captured at application form submission
- Consent copy specifies: what data collected, how used, by whom, for how long
- **Data retention:** candidate data purged 6 months after role closure (automated deletion job)
- **GitHub enrichment:** strictly opt-in — URL must be voluntarily submitted; no unsolicited scraping
- **Explainability:** every scoring decision has cited evidence; no unexplained rejections

### Bias Safeguards
- Absence of GitHub is **never** a negative signal — `NO_GITHUB` multiplier = `UNVERIFIABLE` multiplier (0.8)
- Sparse profiles always → UNVERIFIABLE, never CONTRADICTED
- Critical for: engineers from enterprise backgrounds, tier-2 cities, limited open-source exposure
- Prompt engineering audit required before external launch — test Chain 3A across diverse profiles (tier-2 cities, non-CS degrees, bootcamp graduates)
- `ScoringEvent` audit trail is immutable — enables retrospective bias analysis

### Technical Security
- GitHub PATs stored as environment variables, **never hardcoded, never logged**
- Supabase RLS enforced at database layer — not just application layer
- JWT validation on every protected endpoint
- `tenant_id` in JWT — all queries automatically scoped, even on application bugs
- File uploads: virus scan before processing (post-MVP addition)
- Resume files stored separately from structured data (Supabase Storage)

### Future Compliance (US/EU — Do Not Pre-Build)
- NYC Local Law 144: annual third-party bias audit
- EU AI Act: conformity assessment, human oversight documentation
- These are separate engineering + legal projects — plan only when market expansion confirmed

---

## 28. Development Phases

### Phase 0 — Foundation (Days 1–3)
- Supabase project: full schema, pgvector extension, Realtime enabled, RLS policies
- FastAPI scaffold: core routes, background task runner, httpx async client
- Next.js scaffold: basic layout, job creation form skeleton
- Docker compose: backend + frontend + MLflow running locally
- GitHub PAT wrapper: async request function + PAT pool class
- BGE-M3 baked into Docker image (verify embedding output)
- Prompt template files committed to `/prompts/v1/` — no inline prompts ever
- pymupdf4llm installed; PDF → Markdown verified end-to-end on sample resumes
- LangGraph graphs scaffolded: job graph + candidate subgraph structure

### Phase 1 — Core Pipeline (Days 4–8)
- Chain 1: JD upload → Gemini → JD criteria stored with job
- Chain 2: Resume bulk upload → pymupdf4llm → Gemini → ResumeClaims
- GitHub enrichment: all 7 endpoint groups, asyncio fan-out, PAT pool
- SBOM parsing + README extraction confirmed working
- Cross-validation logic: CONFIRMED / CONTRADICTED / UNVERIFIABLE per claim
- Sparse profile guard implemented and tested
- BGE-M3 hybrid embedding: JD criteria + resume chunks stored in pgvector
- Scoring formula: hybrid score × validation multiplier → aggregate → rank
- LangGraph parallel superstep confirmed (github_enrichment || embed_resume)
- Supabase Realtime: progress updates from worker → WebSocket push to frontend

### Phase 2 — Output Layer (Days 9–12)
- Chain 3A: Universal reasoning prompt, GPT-OSS 120B, full candidate pool context
- Chain 3B: Interview question generation, abatch across all candidates
- Ranked pipeline view UI: scores, flags, enrichment states, recommendation badges
- Candidate detail view: full breakdown + evidence strings + interview questions
- Application form page `/apply/{job_id}`: fields, consent copy, submission trigger
- All named error states visible in UI — no silent failures
- Copy-to-clipboard for question set

### Phase 3 — Internal Launch (Days 13–14)
- End-to-end test on real Wednesday hiring pipeline (live resumes, live JD)
- Bug fixes from dogfood session
- Deploy: backend → Render, frontend → Vercel
- Internal team onboarding; structured feedback collection on output quality
- GitHub Actions CD pipeline live and tested

### Phase 4 — Post-MVP (Month 2+)
- Chain 4: Feedback standardisation → InterviewOutcome storage
- Round 2 personalised follow-up question generation
- Redis + Celery replacing FastAPI BackgroundTasks
- Full Supabase RLS enforcement for second tenant (when first external customer onboards)
- MLflow dashboards activated; scoring accuracy tracking begins
- Fair queue implementation for multi-tenant resource sharing
- GitLab + Bitbucket enrichment APIs
- Learning loop: criterion weight recalibration (gated at N ≥ 30)
- Stripe usage-based billing infrastructure
- Pinecone migration assessment (if pgvector shows bottleneck)

---

## 29. Monetisation

| Tier | Price | Limit | Key Features |
|---|---|---|---|
| Starter | $99/mo | 200 candidates/month | Core screening + interview questions |
| Growth | $299/mo | 1,000 candidates/month | + Learning loop activation |
| Scale | $799/mo | Unlimited | + API access + ATS integrations |

### GTM Sequence
1. **Month 1–2:** Dogfood at Wednesday Solutions
2. **Month 3–6:** Warm referrals to Wednesday's startup clients (assisted onboarding)
3. **Month 6+:** Outbound to Indian tech-forward SMBs
4. **Post-PMF:** US/EU expansion — dedicated compliance build

### Retention Mechanic
Per-tenant score recalibration creates genuine switching cost. The calibration data is specific to each company's hiring patterns and cannot be meaningfully replicated by a competitor. This is the strategic moat.

---

## 30. Future Expansion

- **ATS integrations** — Keka, Darwinbox (Indian market), Greenhouse, Lever (international)
- **GitLab/Bitbucket enrichment** — GitLab REST API comparable to GitHub's
- **LinkedIn enrichment** — non-technical role validation (subject to ToS constraints)
- **Candidate-facing transparency report** — what was assessed, what was flagged, what was unverifiable
- **Team-fit scoring** — past successful hire profiles as additional scoring signal
- **Multi-region deployment** — India data residency for DPDP; separate envelope for US/EU
- **Video interview analysis** — async video screening with LLM transcript assessment
- **BGE-M3 fine-tuning** — train on your own job-resume-outcome pairs (10–30% accuracy gain)
- **Prompt A/B testing** — MLflow experiment tracking across prompt versions

---

## Architecture Diagram — Complete System

```
HIRING MANAGER
      ↓
Next.js (Vercel)
      ↓
FastAPI (Render) — Supabase Auth JWT validation
      ↓
LangGraph Job Graph
  ├── Chain 1: Gemini 2.5 Flash → JD Criteria
  └── Load Candidates → Send API (fan-out)
           ↓ (× N candidates, max_concurrency=10)
      LangGraph Candidate Subgraph
        ├── pymupdf4llm → Chain 2: Gemini → ResumeClaims
        ├── [PARALLEL SUPERSTEP]
        │     ├── GitHub REST API (asyncio + PAT Pool)
        │     │     └── User + Repos + Languages + Stats + README + SBOM + Events
        │     └── BGE-M3 (local) → pgvector embeddings
        ├── Cross-Validation Engine (deterministic Python)
        │     └── CONFIRMED / CONTRADICTED / UNVERIFIABLE per claim
        ├── Scoring Formula (deterministic math)
        │     └── hybrid_score × multiplier × weights → aggregate_score
        └── Chain 3B: GPT-OSS 120B (Groq) → Interview Questions
           ↓ (all candidates complete)
      Chain 3A: GPT-OSS 120B (Groq)
        └── Universal Reasoning → Priority Ranking
           ↓
      Supabase (PostgreSQL + pgvector + RLS)
        └── Supabase Realtime → WebSocket → Frontend Progress Bar
           ↓
      POST-MVP:
        Chain 4: Gemini 2.5 Flash → Feedback Standardisation
        MLflow → Observability + Learning Loop
        Redis + Celery → Production Queue
```

---

*Version 3.0 — Finalised March 2026*
*Implements all design decisions from full architecture review session*
*Next document: Sprint 0 task breakdown and Day 1 setup guide*