-- ============================================================================
-- Migrate embeddings provider from BGE-M3 (1024 dim) to gemini-embedding-001 (3072 dim)
-- Run this in Supabase SQL Editor before re-running jobs/candidates.
-- ============================================================================

-- Existing embedding rows are incompatible due to vector dimension change.
DELETE FROM jd_embeddings;
DELETE FROM resume_embeddings;

-- Update vector dimensions.
ALTER TABLE jd_embeddings
    ALTER COLUMN embedding TYPE vector(3072);

ALTER TABLE resume_embeddings
    ALTER COLUMN embedding TYPE vector(3072);

-- Recreate cosine indexes.
DROP INDEX IF EXISTS idx_jd_embeddings_vector;
DROP INDEX IF EXISTS idx_resume_embeddings_vector;
DROP INDEX IF EXISTS jd_embeddings_embedding_idx;
DROP INDEX IF EXISTS resume_embeddings_embedding_idx;

CREATE INDEX jd_embeddings_embedding_idx
    ON jd_embeddings USING ivfflat (embedding vector_cosine_ops);

CREATE INDEX resume_embeddings_embedding_idx
    ON resume_embeddings USING ivfflat (embedding vector_cosine_ops);
