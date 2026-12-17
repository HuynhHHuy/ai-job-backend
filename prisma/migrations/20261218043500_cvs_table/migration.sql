-- CreateEnum
CREATE TYPE "ai_status" AS ENUM ('PENDING', 'PROCESSING', 'DONE', 'FAILED');

-- CreateTable
CREATE TABLE "cvs" (
    "id" UUID NOT NULL,
    "candidate_id" UUID NOT NULL,
    "file_key" TEXT NOT NULL,
    "file_name" TEXT NOT NULL,
    "file_size" INTEGER NOT NULL,
    "file_sha256" CHAR(64) NOT NULL,
    "raw_text" TEXT,
    "parsed" JSONB,
    "embedding" vector(768),
    "embedding_model" TEXT,
    "ai_status" "ai_status" NOT NULL DEFAULT 'PENDING',
    "ai_error" TEXT,
    "ai_error_code" TEXT,
    "ai_updated_at" TIMESTAMPTZ(3),
    "is_default" BOOLEAN NOT NULL DEFAULT false,
    "hidden_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "cvs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "cvs_file_key_key" ON "cvs"("file_key");

-- CreateIndex
CREATE INDEX "cvs_candidate_id_created_at_idx" ON "cvs"("candidate_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "cvs_ai_status_ai_updated_at_idx" ON "cvs"("ai_status", "ai_updated_at");

-- Partial unique index: at most one default CV per candidate (erd.md section 3, CV-01 AC2).
CREATE UNIQUE INDEX "cvs_candidate_default_key"
    ON "cvs" ("candidate_id")
    WHERE "is_default" = true;

-- AddForeignKey
ALTER TABLE "cvs" ADD CONSTRAINT "cvs_candidate_id_fkey" FOREIGN KEY ("candidate_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
