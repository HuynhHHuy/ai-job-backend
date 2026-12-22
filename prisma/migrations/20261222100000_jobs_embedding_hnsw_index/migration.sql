-- Semantic job search (AI-03 AC2, S6-06). Same predicate as the public listing
-- index, minus the deadline, which moves every day.
CREATE INDEX "jobs_public_embedding_idx" ON "jobs"
  USING hnsw ("embedding" vector_cosine_ops)
  WHERE "status" = 'OPEN' AND "deleted_at" IS NULL AND "hidden_at" IS NULL;
