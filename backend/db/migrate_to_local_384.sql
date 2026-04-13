-- =========================================================================
-- MIGRATION: Switch Embeddings to Local 384-Dimensions
-- Run this in your Supabase SQL Editor
-- =========================================================================

-- 1. Drop existing indexes that depend on the 3072-dim vectors
DROP INDEX IF EXISTS jd_embeddings_embedding_idx;
DROP INDEX IF EXISTS resume_embeddings_embedding_idx;

-- 2. Alter columns to vector(384)
-- This will clear existing data because 3072-dim vectors cannot be cast to 384-dim
ALTER TABLE jd_embeddings 
  ALTER COLUMN embedding TYPE vector(384) 
  USING NULL;

ALTER TABLE resume_embeddings 
  ALTER COLUMN embedding TYPE vector(384) 
  USING NULL;

-- 3. Re-create the cosine distance indexes for 384 dimensions
CREATE INDEX jd_embeddings_embedding_idx ON jd_embeddings USING ivfflat (embedding vector_cosine_ops);
CREATE INDEX resume_embeddings_embedding_idx ON resume_embeddings USING ivfflat (embedding vector_cosine_ops);

-- 4. Reset candidates' embeddings status to false so they get re-processed
UPDATE candidates SET embeddings_stored = false;

COMMIT;
