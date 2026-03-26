-- =========================================================================
-- HIRING SCREENER — POSTGRESQL SCHEMA (SUPABASE)
-- Includes: pgvector, Tables, and Row-Level Security (RLS) policies
-- =========================================================================

-- Enable pgvector extension
CREATE EXTENSION IF NOT EXISTS vector;

-- Enable UUID generation
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- =========================================================================
-- 1. TABLES
-- =========================================================================

CREATE TABLE tenants (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    name TEXT NOT NULL,
    settings JSONB DEFAULT '{}'::jsonb,
    default_scoring_weights JSONB DEFAULT '{"Python": 0.35, "System Design": 0.30}'::jsonb,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

CREATE TABLE jobs (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    raw_jd TEXT NOT NULL,
    extracted_criteria JSONB,
    scoring_weights JSONB,
    prompt_version TEXT DEFAULT 'v1',
    status TEXT DEFAULT 'queued', -- queued | processing | complete | failed
    progress INTEGER DEFAULT 0,
    current_step TEXT,
    apply_url TEXT,
    created_by UUID, -- hiring manager auth.users.id
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

CREATE TABLE candidates (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    job_id UUID NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    email TEXT NOT NULL,
    github_url TEXT,
    resume_url TEXT,
    parsed_claims JSONB,
    github_signals JSONB,
    enrichment_status TEXT, -- completed | failed | no_github | sparse
    embeddings_stored BOOLEAN DEFAULT false,
    scores JSONB,
    aggregate_score FLOAT,
    rank INTEGER,
    interview_questions JSONB,
    reasoning JSONB,
    parse_status TEXT, -- parsed | manual_review_required | failed
    consent_given_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

CREATE TABLE jd_embeddings (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    job_id UUID NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    criterion TEXT NOT NULL,
    embedding vector(3072), -- gemini-embedding-001 default dimension is 3072
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

CREATE TABLE resume_embeddings (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    candidate_id UUID NOT NULL REFERENCES candidates(id) ON DELETE CASCADE,
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    chunk_type TEXT, -- 'skill' | 'experience' | 'project' | 'readme' | 'sbom'
    chunk_text TEXT,
    embedding vector(3072), -- gemini-embedding-001 default dimension is 3072
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

CREATE TABLE scoring_events (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    candidate_id UUID NOT NULL REFERENCES candidates(id) ON DELETE CASCADE,
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    criterion TEXT NOT NULL,
    claim_text TEXT,
    evidence_text TEXT,
    validation_state TEXT NOT NULL, -- CONFIRMED | CONTRADICTED | UNVERIFIABLE
    base_score FLOAT,
    multiplier FLOAT,
    adjusted_score FLOAT,
    embedding_source TEXT, -- resume_chunk | readme | sbom
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

-- =========================================================================
-- 2. ROW-LEVEL SECURITY (RLS) POLICIES
-- =========================================================================

-- Enable RLS on all tables
ALTER TABLE tenants ENABLE ROW LEVEL SECURITY;
ALTER TABLE jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE candidates ENABLE ROW LEVEL SECURITY;
ALTER TABLE jd_embeddings ENABLE ROW LEVEL SECURITY;
ALTER TABLE resume_embeddings ENABLE ROW LEVEL SECURITY;
ALTER TABLE scoring_events ENABLE ROW LEVEL SECURITY;

-- Note: In Supabase, custom claims in the JWT (like tenant_id) can be accessed via:
-- (auth.jwt() ->> 'tenant_id')::uuid

-- Policy 1: Tenants (Users can only read their own tenant data)
CREATE POLICY "Tenant isolation for tenants table" 
ON tenants 
FOR SELECT 
USING (id = (auth.jwt() ->> 'tenant_id')::uuid);

-- Policy 2: Jobs (Users can only read/write jobs in their tenant)
CREATE POLICY "Tenant isolation for jobs" 
ON jobs 
FOR ALL 
USING (tenant_id = (auth.jwt() ->> 'tenant_id')::uuid)
WITH CHECK (tenant_id = (auth.jwt() ->> 'tenant_id')::uuid);

-- Policy 3: Candidates
CREATE POLICY "Tenant isolation for candidates" 
ON candidates 
FOR ALL 
USING (tenant_id = (auth.jwt() ->> 'tenant_id')::uuid)
WITH CHECK (tenant_id = (auth.jwt() ->> 'tenant_id')::uuid);

-- Policy 4: JD Embeddings
CREATE POLICY "Tenant isolation for jd_embeddings" 
ON jd_embeddings 
FOR ALL 
USING (tenant_id = (auth.jwt() ->> 'tenant_id')::uuid)
WITH CHECK (tenant_id = (auth.jwt() ->> 'tenant_id')::uuid);

-- Policy 5: Resume Embeddings
CREATE POLICY "Tenant isolation for resume_embeddings" 
ON resume_embeddings 
FOR ALL 
USING (tenant_id = (auth.jwt() ->> 'tenant_id')::uuid)
WITH CHECK (tenant_id = (auth.jwt() ->> 'tenant_id')::uuid);

-- Policy 6: Scoring Events (Immutable - Insert and Select only)
CREATE POLICY "Tenant isolation read scoring_events" 
ON scoring_events 
FOR SELECT 
USING (tenant_id = (auth.jwt() ->> 'tenant_id')::uuid);

CREATE POLICY "Tenant isolation insert scoring_events" 
ON scoring_events 
FOR INSERT 
WITH CHECK (tenant_id = (auth.jwt() ->> 'tenant_id')::uuid);

-- =========================================================================
-- 3. INDEXES
-- =========================================================================

-- Standard foreign key indexes
CREATE INDEX idx_jobs_tenant ON jobs(tenant_id);
CREATE INDEX idx_candidates_job ON candidates(job_id);
CREATE INDEX idx_candidates_tenant ON candidates(tenant_id);
CREATE INDEX idx_jd_embeddings_job ON jd_embeddings(job_id);
CREATE INDEX idx_resume_embeddings_candidate ON resume_embeddings(candidate_id);

-- pgvector cosine distance index (speeds up base_score queries)
CREATE INDEX jd_embeddings_embedding_idx ON jd_embeddings USING ivfflat (embedding vector_cosine_ops);
CREATE INDEX resume_embeddings_embedding_idx ON resume_embeddings USING ivfflat (embedding vector_cosine_ops);

-- =========================================================================
-- 4. REALTIME
-- =========================================================================

-- Enable realtime broadcasts for the jobs and candidates tables to power the frontend progress bar and realtime candidate list
alter publication supabase_realtime add table jobs, candidates;
