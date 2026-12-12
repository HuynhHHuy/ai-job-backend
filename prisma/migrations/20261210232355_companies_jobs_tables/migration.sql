-- CreateEnum
CREATE TYPE "company_size" AS ENUM ('S_1_10', 'S_11_50', 'S_51_200', 'S_201_1000', 'S_1000_PLUS');

-- CreateEnum
CREATE TYPE "work_mode" AS ENUM ('ONSITE', 'HYBRID', 'REMOTE');

-- CreateEnum
CREATE TYPE "job_level" AS ENUM ('INTERN', 'FRESHER', 'JUNIOR', 'MIDDLE', 'SENIOR', 'LEAD');

-- CreateEnum
CREATE TYPE "job_status" AS ENUM ('DRAFT', 'OPEN', 'CLOSED');

-- CreateTable
CREATE TABLE "companies" (
    "id" UUID NOT NULL,
    "owner_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "website" TEXT,
    "address" TEXT,
    "size" "company_size",
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "companies_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "jobs" (
    "id" UUID NOT NULL,
    "company_id" UUID NOT NULL,
    "created_by" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "requirements" TEXT NOT NULL,
    "required_skills" TEXT[],
    "nice_to_have_skills" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "location" TEXT NOT NULL,
    "work_mode" "work_mode" NOT NULL,
    "level" "job_level" NOT NULL,
    "salary_min" INTEGER,
    "salary_max" INTEGER,
    "currency" CHAR(3) NOT NULL DEFAULT 'VND',
    "deadline" DATE NOT NULL,
    "status" "job_status" NOT NULL DEFAULT 'DRAFT',
    "published_at" TIMESTAMPTZ(3),
    "hidden_at" TIMESTAMPTZ(3),
    "hidden_reason" TEXT,
    "deleted_at" TIMESTAMPTZ(3),
    "embedding" vector(768),
    "embedding_model" TEXT,
    "embedding_hash" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "jobs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "companies_owner_id_key" ON "companies"("owner_id");

-- CreateIndex
CREATE INDEX "jobs_company_id_status_idx" ON "jobs"("company_id", "status");

-- CreateIndex
CREATE INDEX "jobs_title_idx" ON "jobs" USING GIN ("title" gin_trgm_ops);

-- CreateIndex
CREATE INDEX "jobs_description_idx" ON "jobs" USING GIN ("description" gin_trgm_ops);

-- CreateIndex
CREATE INDEX "jobs_required_skills_idx" ON "jobs" USING GIN ("required_skills");

-- CreateIndex
CREATE INDEX "jobs_nice_to_have_skills_idx" ON "jobs" USING GIN ("nice_to_have_skills");

-- AddForeignKey
ALTER TABLE "companies" ADD CONSTRAINT "companies_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "jobs" ADD CONSTRAINT "jobs_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "jobs" ADD CONSTRAINT "jobs_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Partial index for public job search sorted by newest (erd.md section 3).
CREATE INDEX "jobs_public_published_at_idx"
    ON "jobs" ("published_at" DESC)
    WHERE "status" = 'OPEN' AND "deleted_at" IS NULL AND "hidden_at" IS NULL;

-- Salary invariants (JOB-02 AC2, erd.md section 3).
ALTER TABLE "jobs"
    ADD CONSTRAINT "jobs_salary_min_non_negative_check"
        CHECK ("salary_min" IS NULL OR "salary_min" >= 0),
    ADD CONSTRAINT "jobs_salary_max_non_negative_check"
        CHECK ("salary_max" IS NULL OR "salary_max" >= 0),
    ADD CONSTRAINT "jobs_salary_range_check"
        CHECK ("salary_min" IS NULL OR "salary_max" IS NULL OR "salary_min" <= "salary_max");
