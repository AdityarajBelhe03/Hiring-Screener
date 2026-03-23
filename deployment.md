Let me get the current Cloud Run and GitHub Actions specifics before writing the plan.Here is the complete deployment plan. Read it fully before starting anything.

---

## Architecture Overview

```
GitHub (main branch)
  ↓ push triggers
GitHub Actions
  ↓ builds Docker image
  ↓ pushes to
Artifact Registry (asia-south1)
  ↓ deploys to
Cloud Run (asia-south1, Mumbai) ← Backend FastAPI
  ↑
Vercel ← Frontend Next.js
  (auto-deploys from GitHub on push)

Supabase ← Database (already running)
Groq API ← LLM calls
Gemini API ← Embeddings
```

---

## Phase 1 — Google Cloud Console Setup

Do these steps once manually before any CI/CD.

---

### Step 1.1 — Create GCP Project

Go to console.cloud.google.com:

```
1. Click project dropdown (top left) → New Project
2. Name: hiring-screener
3. Note your PROJECT_ID — it looks like hiring-screener-441209
   (GCP appends a number to make it unique)
4. Click Create
5. Select the new project from the dropdown
```

---

### Step 1.2 — Enable Required APIs

In Cloud Console → APIs & Services → Enable APIs:

```
Enable ALL of these (search each one):

1. Cloud Run API
2. Artifact Registry API
3. Cloud Build API
4. IAM Service Account Credentials API
5. Secret Manager API
6. Container Registry API (optional, Artifact Registry is preferred)
```

Or run this in Cloud Shell (top right toolbar in console):

```bash
gcloud services enable \
  run.googleapis.com \
  artifactregistry.googleapis.com \
  cloudbuild.googleapis.com \
  iam.googleapis.com \
  secretmanager.googleapis.com \
  iamcredentials.googleapis.com
```

---

### Step 1.3 — Create Artifact Registry Repository

This stores your Docker images:

```
Console → Artifact Registry → Create Repository

Name:     hiring-screener
Format:   Docker
Mode:     Standard
Region:   asia-south1
Click Create
```

Your image path will be:
```
asia-south1-docker.pkg.dev/YOUR_PROJECT_ID/hiring-screener/backend:latest
```

---

### Step 1.4 — Create Service Account for GitHub Actions

Console → IAM & Admin → Service Accounts → Create Service Account:

```
Name:        github-actions-deployer
Description: Used by GitHub Actions to deploy to Cloud Run
Click Create and Continue

Grant these roles:
  - Artifact Registry Writer
    (push Docker images)
  - Cloud Run Admin
    (deploy and update services)
  - Service Account User
    (act as service account during deploy)
  - Secret Manager Secret Accessor
    (read secrets at runtime — optional but recommended)

Click Done
```

---

### Step 1.5 — Set Up Workload Identity Federation

This is the modern secure way — no JSON key files stored in GitHub. Create and configure Workload Identity Federation for GitHub — this is the recommended approach over service account keys.

Run these in Cloud Shell. Replace `YOUR_PROJECT_ID` throughout:

```bash
# Set variables
export PROJECT_ID=hiring-screener-490812
export PROJECT_NUMBER=$(gcloud projects describe $PROJECT_ID --format='value(projectNumber)')
export POOL_NAME=github-actions-pool
export PROVIDER_NAME=github-provider
export SA_EMAIL=github-actions-deployer@$PROJECT_ID.iam.gserviceaccount.com
export GITHUB_REPO=adityaraj-wednesday/hiring-screener

# Create Workload Identity Pool
gcloud iam workload-identity-pools create $POOL_NAME \
  --project=$hiring-screener-490812 \
  --location=global \
  --display-name="GitHub Actions Pool"

# Create OIDC Provider
gcloud iam workload-identity-pools providers create-oidc $PROVIDER_NAME \
  --project=$PROJECT_ID \
  --location=global \
  --workload-identity-pool=$POOL_NAME \
  --display-name="GitHub Provider" \
  --attribute-mapping="google.subject=assertion.sub,attribute.actor=assertion.actor,attribute.repository=assertion.repository" \
  --issuer-uri="https://token.actions.githubusercontent.com"

# Allow GitHub repo to impersonate service account
gcloud iam service-accounts add-iam-policy-binding $SA_EMAIL \
  --project=$PROJECT_ID \
  --role="roles/iam.workloadIdentityUser" \
  --member="principalSet://iam.googleapis.com/projects/$PROJECT_NUMBER/locations/global/workloadIdentityPools/$POOL_NAME/attribute.repository/$GITHUB_REPO"

# Print the provider resource name — you'll need this for GitHub Actions
gcloud iam workload-identity-pools providers describe $PROVIDER_NAME \
  --project=$PROJECT_ID \
  --location=global \
  --workload-identity-pool=$POOL_NAME \
  --format='value(name)'
```

Save the output — it looks like:
```
projects/441209/locations/global/workloadIdentityPools/github-actions-pool/providers/github-provider
```

---

### Step 1.6 — Store Secrets in Secret Manager

Never put API keys in environment variables directly in Cloud Run. Use Secret Manager:

```bash
# Create each secret
echo -n "YOUR_GEMINI_API_KEY" | \
  gcloud secrets create GEMINI_API_KEY \
  --data-file=- --project=$PROJECT_ID

echo -n "YOUR_GROQ_API_KEY" | \
  gcloud secrets create GROQ_API_KEY \
  --data-file=- --project=$PROJECT_ID

echo -n "YOUR_SUPABASE_URL" | \
  gcloud secrets create SUPABASE_URL \
  --data-file=- --project=$PROJECT_ID

echo -n "YOUR_SUPABASE_KEY" | \
  gcloud secrets create SUPABASE_KEY \
  --data-file=- --project=$PROJECT_ID

echo -n "YOUR_SUPABASE_DB_URL" | \
  gcloud secrets create SUPABASE_DB_URL \
  --data-file=- --project=$PROJECT_ID

echo -n "YOUR_GITHUB_PAT_1" | \
  gcloud secrets create GITHUB_PAT_1 \
  --data-file=- --project=$PROJECT_ID

echo -n "YOUR_GITHUB_PAT_2" | \
  gcloud secrets create GITHUB_PAT_2 \
  --data-file=- --project=$PROJECT_ID
```

Grant the Cloud Run service account access to secrets:

```bash
for SECRET in GEMINI_API_KEY GROQ_API_KEY SUPABASE_URL SUPABASE_KEY SUPABASE_DB_URL GITHUB_PAT_1 GITHUB_PAT_2; do
  gcloud secrets add-iam-policy-binding $SECRET \
    --member="serviceAccount:$SA_EMAIL" \
    --role="roles/secretmanager.secretAccessor" \
    --project=$PROJECT_ID
done
```

---

### Step 1.7 — Create Cloud Run Service (First Time)

Do this once manually. GitHub Actions will update it on every push:

```bash
gcloud run deploy hiring-screener-backend \
  --image=asia-south1-docker.pkg.dev/$PROJECT_ID/hiring-screener/backend:latest \
  --platform=managed \
  --region=asia-south1 \
  --memory=2Gi \
  --cpu=1 \
  --timeout=300 \
  --concurrency=10 \
  --min-instances=0 \
  --max-instances=3 \
  --allow-unauthenticated \
  --set-secrets=GEMINI_API_KEY=GEMINI_API_KEY:latest,\
GROQ_API_KEY=GROQ_API_KEY:latest,\
SUPABASE_URL=SUPABASE_URL:latest,\
SUPABASE_KEY=SUPABASE_KEY:latest,\
SUPABASE_DB_URL=SUPABASE_DB_URL:latest,\
GITHUB_PAT_1=GITHUB_PAT_1:latest,\
GITHUB_PAT_2=GITHUB_PAT_2:latest \
  --set-env-vars=\
GEMINI_MODEL_PRIMARY=gemini-2.0-flash,\
GEMINI_MODEL_FAST=gemini-2.0-flash,\
GROQ_MODEL_NAME=openai/gpt-oss-120b,\
GROQ_BASE_URL=https://api.groq.com/openai/v1,\
ENABLE_RERANKER=true,\
RERANKER_MODEL=cross-encoder/ms-marco-MiniLM-L-6-v2,\
PROMPT_VERSION=v1,\
MAX_CONCURRENT_PIPELINES=3,\
MAX_CONCURRENT_PIPELINES_PER_TENANT=2,\
CANDIDATE_MAX_CONCURRENCY=2,\
GROQ_TPM_LIMIT=8000,\
LLM_CHAIN_MAX_CONCURRENCY=2,\
ANALYSIS_MAX_CONCURRENCY=3 \
  --project=$PROJECT_ID
```

Note the URL it gives you — looks like:
```
https://hiring-screener-backend-xyz-as.a.run.app
```

This is your `NEXT_PUBLIC_API_URL` for the frontend.

---

## Phase 2 — Backend Dockerfile Verification

Make sure `backend/Dockerfile` is production-ready:

```dockerfile
FROM python:3.12-slim

WORKDIR /app

# Install system dependencies
RUN apt-get update && apt-get install -y \
    gcc \
    g++ \
    && rm -rf /var/lib/apt/lists/*

# Copy and install Python dependencies
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt \
    --break-system-packages 2>/dev/null || \
    pip install --no-cache-dir -r requirements.txt

# Pre-download DeBERTa reranker model at build time
# So it doesn't download at startup (slow cold start)
RUN python -c "from sentence_transformers import CrossEncoder; \
    CrossEncoder('cross-encoder/ms-marco-MiniLM-L-6-v2')" \
    || echo "Reranker pre-download skipped"

# Copy application code
COPY . .

# Cloud Run requires PORT env variable
ENV PORT=8080
EXPOSE 8080

# Start FastAPI
CMD ["uvicorn", "main:app", \
     "--host", "0.0.0.0", \
     "--port", "8080", \
     "--workers", "1", \
     "--timeout-keep-alive", "30"]
```

---

## Phase 3 — GitHub Actions Workflows

Create these two files in your repo.

---

### File 1: `.github/workflows/deploy-backend.yml`

```yaml
name: Deploy Backend to Cloud Run

on:
  push:
    branches:
      - main
    paths:
      - 'backend/**'
      - '.github/workflows/deploy-backend.yml'
  workflow_dispatch:  # allows manual trigger from GitHub UI

env:
  PROJECT_ID: YOUR_PROJECT_ID
  REGION: asia-south1
  SERVICE: hiring-screener-backend
  REGISTRY: asia-south1-docker.pkg.dev
  IMAGE: asia-south1-docker.pkg.dev/YOUR_PROJECT_ID/hiring-screener/backend
  WORKLOAD_IDENTITY_PROVIDER: projects/YOUR_PROJECT_NUMBER/locations/global/workloadIdentityPools/github-actions-pool/providers/github-provider
  SERVICE_ACCOUNT: github-actions-deployer@YOUR_PROJECT_ID.iam.gserviceaccount.com

jobs:
  deploy:
    name: Build and Deploy Backend
    runs-on: ubuntu-latest
    permissions:
      contents: read
      id-token: write  # required for Workload Identity Federation

    steps:
      - name: Checkout code
        uses: actions/checkout@v4

      - name: Authenticate to Google Cloud
        id: auth
        uses: google-github-actions/auth@v2
        with:
          workload_identity_provider: ${{ env.WORKLOAD_IDENTITY_PROVIDER }}
          service_account: ${{ env.SERVICE_ACCOUNT }}

      - name: Configure Docker for Artifact Registry
        run: gcloud auth configure-docker ${{ env.REGION }}-docker.pkg.dev --quiet

      - name: Build Docker image
        run: |
          docker build \
            --tag ${{ env.IMAGE }}:${{ github.sha }} \
            --tag ${{ env.IMAGE }}:latest \
            --file backend/Dockerfile \
            ./backend

      - name: Push Docker image to Artifact Registry
        run: |
          docker push ${{ env.IMAGE }}:${{ github.sha }}
          docker push ${{ env.IMAGE }}:latest

      - name: Deploy to Cloud Run
        id: deploy
        uses: google-github-actions/deploy-cloudrun@v2
        with:
          service: ${{ env.SERVICE }}
          region: ${{ env.REGION }}
          image: ${{ env.IMAGE }}:${{ github.sha }}

      - name: Show deployed URL
        run: echo "Backend deployed to ${{ steps.deploy.outputs.url }}"
```

---

### File 2: `.github/workflows/deploy-frontend.yml`

The frontend deploys to Vercel automatically — no Cloud Run needed. But add this workflow to notify when frontend changes are pushed:

```yaml
name: Deploy Frontend to Vercel

on:
  push:
    branches:
      - main
    paths:
      - 'frontend/**'
      - '.github/workflows/deploy-frontend.yml'

jobs:
  deploy:
    name: Trigger Vercel Deployment
    runs-on: ubuntu-latest

    steps:
      - name: Checkout code
        uses: actions/checkout@v4

      - name: Deploy to Vercel
        uses: amondnet/vercel-action@v25
        with:
          vercel-token: ${{ secrets.VERCEL_TOKEN }}
          vercel-org-id: ${{ secrets.VERCEL_ORG_ID }}
          vercel-project-id: ${{ secrets.VERCEL_PROJECT_ID }}
          vercel-args: '--prod'
          working-directory: ./frontend
```

---

## Phase 4 — GitHub Repository Secrets

Go to GitHub → your repo → Settings → Secrets and variables → Actions → New repository secret:

```
GCP secrets (from Workload Identity setup):
  Name: GCP_PROJECT_ID
  Value: your-project-id-441209

Vercel secrets (from vercel.com/account/tokens):
  Name: VERCEL_TOKEN
  Value: from vercel.com → Settings → Tokens → Create

  Name: VERCEL_ORG_ID
  Value: from vercel.com → Settings → General → Your ID

  Name: VERCEL_PROJECT_ID
  Value: from vercel.com → your project → Settings → General
```

---

## Phase 5 — Vercel Frontend Setup

```
1. Go to vercel.com → Add New Project
2. Import your GitHub repository
3. Set Root Directory: frontend
4. Framework Preset: Next.js (auto-detected)
5. Add Environment Variables:

   NEXT_PUBLIC_API_URL = https://hiring-screener-backend-xyz-as.a.run.app
   NEXT_PUBLIC_SUPABASE_URL = your-supabase-url
   NEXT_PUBLIC_SUPABASE_ANON_KEY = your-supabase-anon-key

   ← Check all three boxes: Production, Preview, Development

6. Click Deploy
```

After adding environment variables, ensure you redeploy — environment variables are made available to the app on each deployment.

---

## Phase 6 — CORS Configuration

Your FastAPI backend needs to accept requests from Vercel. Update `main.py`:

```python
from fastapi.middleware.cors import CORSMiddleware

ALLOWED_ORIGINS = [
    "http://localhost:3000",                    # local dev
    "https://hiring-screener.vercel.app",       # your Vercel URL
    "https://hiresignal.wednesday.is",          # custom domain later
]

app.add_middleware(
    CORSMiddleware,
    allow_origins=ALLOWED_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)
```

---

## Phase 7 — Verify Everything Works

Run these checks in order:

```bash
# 1. Verify Cloud Run is running
curl https://hiring-screener-backend-xyz-as.a.run.app/health

# 2. Check logs
gcloud run services logs read hiring-screener-backend \
  --region=asia-south1 \
  --limit=50

# 3. Check pipeline queue stats
curl https://hiring-screener-backend-xyz-as.a.run.app/jobs/{job_id}/candidates/queue/stats

# 4. Verify secrets are mounted
gcloud run services describe hiring-screener-backend \
  --region=asia-south1 \
  --format='value(spec.template.spec.containers[0].env)'
```

---

## Things to Watch Out For

```
1. Cold start latency
   Cloud Run scales to zero — first request after idle
   takes ~15-30 seconds (DeBERTa loading)
   
   Fix: Set min-instances=1 if demo is scheduled
        (costs ~$5-10/month but eliminates cold start)
   
   For MVP: min-instances=0 is fine

2. DeBERTa download at build time
   Make sure the Dockerfile pre-downloads the model
   If not — first cold start tries to download 90MB
   on a cold container which can timeout
   
3. NEXT_PUBLIC_API_URL must be the Cloud Run URL
   Not localhost. The Vercel build bakes this in
   at build time — wrong URL = all API calls fail
   
4. Supabase connection pooling
   Use the session pooler URL (port 5432) not
   the direct connection URL
   Already in your env as SUPABASE_DB_URL

5. GitHub Actions only triggers on paths
   Backend changes → deploy-backend.yml runs
   Frontend changes → deploy-frontend.yml runs
   Unrelated changes → nothing deploys
   This saves GitHub Actions minutes

6. $300 GCP credits timer
   Don't activate the free trial until you're ready
   to actually use it. The 90-day clock starts
   when you add billing, not when you spend.
```

---

## Complete Flow After Setup

```
You make a backend code change
  → git push origin main
  → GitHub Actions detects backend/** changed
  → Builds Docker image (~3-5 minutes)
  → Pushes to Artifact Registry
  → Deploys new revision to Cloud Run
  → Old revision keeps serving traffic during deploy
  → New revision takes over when healthy
  → Zero downtime deployment ✅

You make a frontend code change
  → git push origin main
  → Vercel detects change automatically
  → Builds Next.js (~2-3 minutes)
  → Deploys to Vercel CDN globally
  → Zero downtime deployment ✅

Total time from push to live: ~5 minutes
Manual steps required: 0
```

This is the complete production deployment setup. Do Phase 1 first (console setup), then Phase 3 (GitHub Actions files), then Phase 5 (Vercel). The rest follows naturally.