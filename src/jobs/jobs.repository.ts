import { Injectable } from '@nestjs/common';
import type {
  JobLevel,
  JobStatus,
  WorkMode,
} from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { JobCounts, JobRow, PublicJobRow } from './job.schemas.js';

const JOB_COLUMNS = {
  id: true,
  companyId: true,
  title: true,
  description: true,
  requirements: true,
  requiredSkills: true,
  niceToHaveSkills: true,
  location: true,
  workMode: true,
  level: true,
  salaryMin: true,
  salaryMax: true,
  currency: true,
  deadline: true,
  status: true,
  publishedAt: true,
  hiddenAt: true,
  hiddenReason: true,
  deletedAt: true,
  createdAt: true,
  updatedAt: true,
} as const;

export interface NewJob {
  companyId: string;
  createdById: string;
  title: string;
  description: string;
  requirements: string;
  requiredSkills: string[];
  niceToHaveSkills: string[];
  location: string;
  workMode: WorkMode;
  level: JobLevel;
  salaryMin: number | null;
  salaryMax: number | null;
  currency: string;
  deadline: Date;
}

export interface UpdateJobData {
  title?: string;
  description?: string;
  requirements?: string;
  requiredSkills?: string[];
  niceToHaveSkills?: string[];
  location?: string;
  workMode?: WorkMode;
  level?: JobLevel;
  salaryMin?: number | null;
  salaryMax?: number | null;
  currency?: string;
  deadline?: Date;
  /** Null marks the stored vector as out of date (see `updateJob`). */
  embeddingModel?: null;
  embeddingHash?: null;
}

/** Embedded content plus what decides whether to embed it (AI-03 AC1). */
const EMBED_COLUMNS = {
  id: true,
  title: true,
  description: true,
  requirements: true,
  requiredSkills: true,
  niceToHaveSkills: true,
  workMode: true,
  level: true,
  embeddingModel: true,
  embeddingHash: true,
  updatedAt: true,
} as const;

/** Queries on `jobs`. Soft-deleted rows (`deleted_at IS NOT NULL`) are hidden. */
@Injectable()
export class JobsRepository {
  constructor(private readonly prisma: PrismaService) {}

  findByIdForCompany(id: string, companyId: string): Promise<JobRow | null> {
    return this.prisma.job.findFirst({
      where: { id, companyId, deletedAt: null },
      select: JOB_COLUMNS,
    });
  }

  /** Lists non-deleted jobs owned by `companyId`, ordered by `updatedAt DESC` (JOB-04). */
  async findByCompany(input: {
    companyId: string;
    status?: JobStatus;
    page: number;
    pageSize: number;
  }): Promise<{ rows: JobRow[]; total: number }> {
    const where = {
      companyId: input.companyId,
      deletedAt: null,
      ...(input.status ? { status: input.status } : {}),
    };
    const [rows, total] = await Promise.all([
      this.prisma.job.findMany({
        where,
        orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
        skip: (input.page - 1) * input.pageSize,
        take: input.pageSize,
        select: JOB_COLUMNS,
      }),
      this.prisma.job.count({ where }),
    ]);
    return { rows, total };
  }

  /**
   * Aggregates total, SUBMITTED (new), and AI-scored application counts per job
   * in a single SQL query (JOB-04 AC1, JOB-03 AC6).
   */
  async getApplicationCounts(
    jobIds: readonly string[],
  ): Promise<Map<string, JobCounts>> {
    const map = new Map<string, JobCounts>();
    if (jobIds.length === 0) {
      return map;
    }

    const rows = await this.prisma.$queryRaw<
      Array<{
        jobId: string;
        applicationCount: number;
        newApplicationCount: number;
        scoredApplicationCount: number;
      }>
    >`
      SELECT
        "job_id"::text AS "jobId",
        COUNT(*)::int AS "applicationCount",
        COUNT(*) FILTER (WHERE "status" = 'SUBMITTED'::"application_status")::int AS "newApplicationCount",
        COUNT(*) FILTER (WHERE "ai_status" = 'DONE'::"ai_status")::int AS "scoredApplicationCount"
      FROM "applications"
      WHERE "job_id" = ANY(${jobIds}::uuid[])
      GROUP BY "job_id"
    `;

    for (const row of rows) {
      map.set(row.jobId, {
        applicationCount: row.applicationCount,
        newApplicationCount: row.newApplicationCount,
        scoredApplicationCount: row.scoredApplicationCount,
      });
    }
    return map;
  }

  /**
   * Public job detail (JOB-06): returns OPEN or CLOSED jobs that are neither
   * hidden by admin nor soft-deleted. DRAFT jobs return null (404).
   */
  findPublicById(id: string): Promise<PublicJobRow | null> {
    return this.prisma.job.findFirst({
      where: {
        id,
        status: { in: ['OPEN', 'CLOSED'] },
        hiddenAt: null,
        deletedAt: null,
      },
      select: {
        id: true,
        title: true,
        description: true,
        requirements: true,
        requiredSkills: true,
        niceToHaveSkills: true,
        location: true,
        workMode: true,
        level: true,
        salaryMin: true,
        salaryMax: true,
        currency: true,
        deadline: true,
        status: true,
        publishedAt: true,
        company: {
          select: {
            id: true,
            name: true,
            description: true,
            website: true,
            address: true,
            size: true,
          },
        },
      },
    });
  }

  /** Returns true if the candidate already applied to this job (W02). */
  async hasCandidateApplied(
    jobId: string,
    candidateId: string,
  ): Promise<boolean> {
    const row = await this.prisma.application.findUnique({
      where: { jobId_candidateId: { jobId, candidateId } },
      select: { id: true },
    });
    return row !== null;
  }

  create(data: NewJob): Promise<JobRow> {
    return this.prisma.job.create({ data, select: JOB_COLUMNS });
  }

  /**
   * Writes only if the row is still the one the caller validated against
   * (`updatedAt` unchanged), so two edits can't combine into an invalid job.
   */
  async updateForCompany(
    id: string,
    companyId: string,
    expectedUpdatedAt: Date,
    data: UpdateJobData,
  ): Promise<JobRow | null> {
    const rows = await this.prisma.job.updateManyAndReturn({
      where: { id, companyId, deletedAt: null, updatedAt: expectedUpdatedAt },
      data,
      select: JOB_COLUMNS,
    });
    return rows[0] ?? null;
  }

  /** Atomic status transition guarded by expected `fromStatus` and `deleted_at IS NULL`. */
  async updateStatusForCompany(
    id: string,
    companyId: string,
    fromStatus: JobStatus,
    toStatus: JobStatus,
    publishedAt?: Date,
  ): Promise<JobRow | null> {
    const rows = await this.prisma.job.updateManyAndReturn({
      where: { id, companyId, deletedAt: null, status: fromStatus },
      data: publishedAt
        ? { status: toStatus, publishedAt }
        : { status: toStatus },
      select: JOB_COLUMNS,
    });
    return rows[0] ?? null;
  }

  /** An OPEN job to embed; null once closed or deleted (reopening embeds again). */
  findOpenForEmbedding(id: string) {
    return this.prisma.job.findFirst({
      where: { id, status: 'OPEN', deletedAt: null },
      select: EMBED_COLUMNS,
    });
  }

  /**
   * Stores the vector only if the job is still the version that was embedded.
   * Leaves `updated_at` alone: it orders "my jobs" and guards edits.
   */
  async saveEmbedding(input: {
    id: string;
    expectedUpdatedAt: Date;
    vector: number[];
    model: string;
    hash: string;
  }): Promise<boolean> {
    const affected = await this.prisma.$executeRaw`
      UPDATE "jobs"
      SET "embedding" = ${`[${input.vector.join(',')}]`}::vector,
          "embedding_model" = ${input.model},
          "embedding_hash" = ${input.hash}
      WHERE "id" = ${input.id}::uuid
        AND "updated_at" = ${input.expectedUpdatedAt}
    `;
    return affected > 0;
  }

  /** Atomic soft-delete guarded by owner company and `deleted_at IS NULL`. */
  async softDeleteForCompany(
    id: string,
    companyId: string,
    deletedAt: Date,
  ): Promise<boolean> {
    const { count } = await this.prisma.job.updateMany({
      where: { id, companyId, deletedAt: null },
      data: { deletedAt },
    });
    return count > 0;
  }

  /** Returns true if the job already has at least one application (JOB-03 AC3). */
  async hasApplications(jobId: string): Promise<boolean> {
    const row = await this.prisma.application.findFirst({
      where: { jobId },
      select: { id: true },
    });
    return row !== null;
  }
}
