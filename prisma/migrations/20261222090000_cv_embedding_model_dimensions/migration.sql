-- embedding_model is "model@dimensions" (erd.md section 3); CVs parsed before
-- S6-05 stored only the model name, so their vectors would never be compared.
UPDATE "cvs"
SET "embedding_model" = "embedding_model" || '@768'
WHERE "embedding_model" IS NOT NULL
  AND "embedding_model" NOT LIKE '%@%';
