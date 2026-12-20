-- CreateEnum
CREATE TYPE "ai_task" AS ENUM ('PARSE_CV', 'MATCH', 'EMBED', 'SUGGEST');

-- CreateTable
CREATE TABLE "ai_cache" (
    "id" UUID NOT NULL,
    "task" "ai_task" NOT NULL,
    "input_hash" CHAR(64) NOT NULL,
    "model" TEXT NOT NULL,
    "prompt_version" TEXT NOT NULL,
    "output" JSONB NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ai_cache_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ai_calls" (
    "id" UUID NOT NULL,
    "task" "ai_task" NOT NULL,
    "provider" TEXT NOT NULL,
    "model" TEXT NOT NULL,
    "cache_hit" BOOLEAN NOT NULL,
    "success" BOOLEAN NOT NULL,
    "latency_ms" INTEGER NOT NULL,
    "tokens_in" INTEGER,
    "tokens_out" INTEGER,
    "error_code" TEXT,
    "user_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ai_calls_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ai_cache_task_input_hash_model_prompt_version_key" ON "ai_cache"("task", "input_hash", "model", "prompt_version");

-- CreateIndex
CREATE INDEX "ai_cache_created_at_idx" ON "ai_cache"("created_at");

-- CreateIndex
CREATE INDEX "ai_calls_created_at_idx" ON "ai_calls"("created_at");

-- CreateIndex
CREATE INDEX "ai_calls_task_created_at_idx" ON "ai_calls"("task", "created_at");
