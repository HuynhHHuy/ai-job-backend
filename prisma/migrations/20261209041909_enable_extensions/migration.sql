-- Extensions used by the schema (docs/erd.md):
--   citext   case-insensitive users.email (AUTH-01 AC1, BR-01)
--   pg_trgm  trigram indexes for keyword search on jobs
--   vector   pgvector, vector(768) embeddings and HNSW indexes (AI-03)
-- IF NOT EXISTS: the local Postgres image already creates `vector` at init.
CREATE EXTENSION IF NOT EXISTS citext;
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE EXTENSION IF NOT EXISTS vector;
