import { Injectable } from '@nestjs/common';
import type { StoredMatchResult } from '../ai/prompts/application-match.prompt.js';
import { Prisma } from '../generated/prisma/client.js';
import type {
  AiStatus,
  ApplicationStatus,
  JobLevel,
  JobStatus,
  WorkMode,
} from '../generated/prisma/enums.js';
import { PrismaService } from '../prisma/prisma.service.js';
import {
  ALLOWED_RECRUITER_TRANSITIONS,
  type CandidateApplicationRow,
  type RecruiterApplicationDetailRow,
  type RecruiterApplicationItemRow,
  type RecruiterTargetStatus,
} from './application.schemas.js';

export type ChangeStatusResult =
  | {
      ok: true;
      application: RecruiterApplicationItemRow;
      candidateEmail: string;
      candidateName: string;
      jobTitle: string;
      companyName: string;
    }
  | { ok: false; reason: 'NOT_FOUND' }
  | { ok: false; reason: 'INVALID_STATUS'; currentStatus: ApplicationStatus };

export type BulkRejectSingleResult =
  | {
      ok: true;
      candidateEmail: string;
      candidateName: string;
      jobTitle: string;
      companyName: string;
    }
  | { ok: false; reason: 'NOT_IN_JOB'; status: null }
  | { ok: false; reason: 'FINAL_STATUS'; status: ApplicationStatus };

const RECRUITER_APPLICATION_ITEM_SELECT = {
  id: true,
  status: true,
  aiStatus: true,
  aiError: true,
  aiErrorCode: true,
  matchScore: true,
  matchResult: true,
  createdAt: true,
  candidate: {
    select: {
      id: true,
      fullName: true,
    },
  },
} as const;

const CANDIDATE_APPLICATION_SELECT = {
  id: true,
  coverLetter: true,
  status: true,
  matchScore: true,
  matchResult: true,
  aiStatus: true,
  createdAt: true,
  updatedAt: true,
  job: {
    select: {
      id: true,
      title: true,
      company: { select: { name: true } },
    },
  },
  cv: {
    select: {
      id: true,
      fileName: true,
    },
  },
} as const;

export interface ApplyJobRow {
  id: string;
  status: JobStatus;
  deadline: Date;
  title: string;
  companyName: string;
  recruiterEmail: string;
  recruiterName: string;
}

export type CreateApplicationResult =
  | {
      ok: true;
      application: CandidateApplicationRow;
      candidateEmail: string;
      candidateName: string;
    }
  | { ok: false; reason: 'CV_NOT_FOUND' | 'ALREADY_APPLIED' };

export type WithdrawResult =
  | { ok: true; application: CandidateApplicationRow }
  | { ok: false; reason: 'NOT_FOUND' }
  | { ok: false; reason: 'INVALID_STATUS'; currentStatus: ApplicationStatus };

const WITHDRAWABLE_STATUSES: ApplicationStatus[] = ['SUBMITTED', 'REVIEWING'];

/** Data access for `applications` and `application_status_history` (erd.md). */
@Injectable()
export class ApplicationsRepository {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Loads a visible (non-DRAFT, non-hidden, non-deleted) job for apply checks
   * (UC-11 step 4). Returns `null` when the job should appear as 404.
   */
  async findJobForApply(jobId: string): Promise<ApplyJobRow | null> {
    const row = await this.prisma.job.findFirst({
      where: {
        id: jobId,
        status: { not: 'DRAFT' },
        hiddenAt: null,
        deletedAt: null,
      },
      select: {
        id: true,
        status: true,
        deadline: true,
        title: true,
        company: {
          select: {
            name: true,
            owner: { select: { email: true, fullName: true } },
          },
        },
      },
    });
    if (!row) {
      return null;
    }
    return {
      id: row.id,
      status: row.status,
      deadline: row.deadline,
      title: row.title,
      companyName: row.company.name,
      recruiterEmail: row.company.owner.email,
      recruiterName: row.company.owner.fullName,
    };
  }

  /**
   * Atomically verifies the CV belongs to the candidate and is not hidden
   * (under the same per-candidate advisory lock as `CvsRepository.deleteOrHide`),
   * then inserts `applications` (`SUBMITTED`, `aiStatus = PENDING`) and its
   * initial history row (`null -> SUBMITTED`). Catches `P2002` for double-submit.
   */
  async createWithHistory(input: {
    jobId: string;
    candidateId: string;
    cvId: string;
    coverLetter: string | null;
  }): Promise<CreateApplicationResult> {
    try {
      const created = await this.prisma.$transaction(async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${input.candidateId}, 0))`;

        const cv = await tx.cv.findFirst({
          where: {
            id: input.cvId,
            candidateId: input.candidateId,
            hiddenAt: null,
          },
          select: { id: true },
        });
        if (!cv) {
          return null;
        }

        const app = await tx.application.create({
          data: {
            jobId: input.jobId,
            candidateId: input.candidateId,
            cvId: input.cvId,
            coverLetter: input.coverLetter,
            status: 'SUBMITTED',
            aiStatus: 'PENDING',
          },
          select: {
            ...CANDIDATE_APPLICATION_SELECT,
            candidate: { select: { email: true, fullName: true } },
          },
        });

        await tx.applicationStatusHistory.create({
          data: {
            applicationId: app.id,
            fromStatus: null,
            toStatus: 'SUBMITTED',
            changedById: input.candidateId,
          },
          select: { id: true },
        });

        return app;
      });
      if (!created) {
        return { ok: false, reason: 'CV_NOT_FOUND' };
      }
      const { candidate, ...application } = created;
      return {
        ok: true,
        application,
        candidateEmail: candidate.email,
        candidateName: candidate.fullName,
      };
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        return { ok: false, reason: 'ALREADY_APPLIED' };
      }
      throw error;
    }
  }

  /** Lists a candidate's own applications ordered newest first (APP-02). */
  async findByCandidate(input: {
    candidateId: string;
    status?: ApplicationStatus;
    page: number;
    pageSize: number;
  }): Promise<{ rows: CandidateApplicationRow[]; total: number }> {
    const where: Prisma.ApplicationWhereInput = {
      candidateId: input.candidateId,
      ...(input.status ? { status: input.status } : {}),
    };
    const [rows, total] = await Promise.all([
      this.prisma.application.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: (input.page - 1) * input.pageSize,
        take: input.pageSize,
        select: CANDIDATE_APPLICATION_SELECT,
      }),
      this.prisma.application.count({ where }),
    ]);
    return { rows, total };
  }

  /**
   * Atomically withdraws an application if owned by `candidateId` and still in
   * `SUBMITTED` or `REVIEWING`, recording a status history row in the same
   * transaction (APP-03, UC-13).
   */
  withdrawForCandidate(
    id: string,
    candidateId: string,
  ): Promise<WithdrawResult> {
    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.application.findFirst({
        where: { id, candidateId },
        select: { id: true, status: true },
      });
      if (!existing) {
        return { ok: false, reason: 'NOT_FOUND' };
      }
      if (!WITHDRAWABLE_STATUSES.includes(existing.status)) {
        return {
          ok: false,
          reason: 'INVALID_STATUS',
          currentStatus: existing.status,
        };
      }

      const updatedRows = await tx.application.updateManyAndReturn({
        where: {
          id,
          candidateId,
          status: existing.status,
        },
        data: { status: 'WITHDRAWN' },
        select: CANDIDATE_APPLICATION_SELECT,
      });

      const updated = updatedRows[0];
      if (!updated) {
        const latest = await tx.application.findFirst({
          where: { id, candidateId },
          select: { status: true },
        });
        if (!latest) {
          return { ok: false, reason: 'NOT_FOUND' };
        }
        return {
          ok: false,
          reason: 'INVALID_STATUS',
          currentStatus: latest.status,
        };
      }

      await tx.applicationStatusHistory.create({
        data: {
          applicationId: updated.id,
          fromStatus: existing.status,
          toStatus: 'WITHDRAWN',
          changedById: candidateId,
        },
        select: { id: true },
      });

      return { ok: true, application: updated };
    });
  }

  /**
   * Atomically claims a PENDING application for AI scoring (ADR-013).
   * Returns `null` when missing or no longer PENDING.
   */
  async claimForScoring(id: string): Promise<{
    id: string;
    candidateId: string;
    cv: { id: string; aiStatus: AiStatus; parsed: unknown };
    job: {
      title: string;
      level: JobLevel;
      workMode: WorkMode;
      requiredSkills: string[];
      niceToHaveSkills: string[];
      requirements: string;
      description: string;
    };
  } | null> {
    const rows = await this.prisma.application.updateManyAndReturn({
      where: { id, aiStatus: 'PENDING' },
      data: {
        aiStatus: 'PROCESSING',
        aiError: null,
        aiErrorCode: null,
        aiUpdatedAt: new Date(),
      },
      select: {
        id: true,
        candidateId: true,
        cv: { select: { id: true, aiStatus: true, parsed: true } },
        job: {
          select: {
            title: true,
            level: true,
            workMode: true,
            requiredSkills: true,
            niceToHaveSkills: true,
            requirements: true,
            description: true,
          },
        },
      },
    });
    return rows[0] ?? null;
  }

  async resetToPendingForRetry(id: string): Promise<void> {
    await this.prisma.application.updateMany({
      where: { id, aiStatus: 'PROCESSING' },
      data: { aiStatus: 'PENDING', aiUpdatedAt: new Date() },
    });
  }

  async markScoreDone(input: {
    id: string;
    score: number;
    matchResult: StoredMatchResult;
  }): Promise<void> {
    await this.prisma.application.updateMany({
      where: { id: input.id, aiStatus: 'PROCESSING' },
      data: {
        matchScore: input.score,
        matchResult: input.matchResult as unknown as Prisma.InputJsonValue,
        aiStatus: 'DONE',
        aiError: null,
        aiErrorCode: null,
        aiUpdatedAt: new Date(),
      },
    });
  }

  async markScoreFailed(
    id: string,
    code: 'AI_CV_NOT_PARSED' | 'AI_FAILED',
    message: string,
  ): Promise<void> {
    await this.prisma.application.updateMany({
      where: { id, aiStatus: 'PROCESSING' },
      data: {
        aiStatus: 'FAILED',
        aiErrorCode: code,
        aiError: message,
        aiUpdatedAt: new Date(),
      },
    });
  }

  /** Finds a recruiter-owned application's AI status (404 if not owned by company). */
  findAiStatusForCompany(
    id: string,
    companyId: string,
  ): Promise<{ id: string; aiStatus: AiStatus } | null> {
    return this.prisma.application.findFirst({
      where: { id, job: { companyId, deletedAt: null } },
      select: { id: true, aiStatus: true },
    });
  }

  /** Atomically transitions a DONE/FAILED application back to PENDING for rescore. */
  async resetSingleForRescore(
    id: string,
    companyId: string,
  ): Promise<boolean> {
    const { count } = await this.prisma.application.updateMany({
      where: {
        id,
        aiStatus: { in: ['DONE', 'FAILED'] },
        job: { companyId, deletedAt: null },
      },
      data: {
        aiStatus: 'PENDING',
        matchScore: null,
        matchResult: Prisma.DbNull,
        aiError: null,
        aiErrorCode: null,
        aiUpdatedAt: new Date(),
      },
    });
    return count > 0;
  }

  /** Checks that a non-deleted job belongs to `companyId`. */
  async ownsJob(jobId: string, companyId: string): Promise<boolean> {
    const row = await this.prisma.job.findFirst({
      where: { id: jobId, companyId, deletedAt: null },
      select: { id: true },
    });
    return row !== null;
  }

  /**
   * JOB-03 AC6: resets all non-final, non-in-progress applications of `jobId`
   * back to PENDING for batch rescoring, returning their IDs.
   */
  async resetJobApplicationsForRescore(jobId: string): Promise<string[]> {
    const rows = await this.prisma.application.updateManyAndReturn({
      where: {
        jobId,
        status: { in: ['SUBMITTED', 'REVIEWING', 'SHORTLISTED'] },
        aiStatus: { in: ['DONE', 'FAILED'] },
      },
      data: {
        aiStatus: 'PENDING',
        matchScore: null,
        matchResult: Prisma.DbNull,
        aiError: null,
        aiErrorCode: null,
        aiUpdatedAt: new Date(),
      },
      select: { id: true },
    });
    return rows.map((r) => r.id);
  }

  /**
   * Lists a job's applications for its recruiter (APP-04).
   * Stable order: `matchScore DESC NULLS LAST, createdAt ASC, id ASC`.
   * When `minScore` or `maxScore` is provided, unscored rows (`matchScore IS NULL`)
   * are excluded per api-spec.md OQ-27.
   */
  async findByJobForRecruiter(input: {
    jobId: string;
    status?: ApplicationStatus;
    minScore?: number;
    maxScore?: number;
    page: number;
    pageSize: number;
  }): Promise<{ rows: RecruiterApplicationItemRow[]; total: number }> {
    const hasScoreFilter =
      input.minScore !== undefined || input.maxScore !== undefined;
    const where: Prisma.ApplicationWhereInput = {
      jobId: input.jobId,
      ...(input.status ? { status: input.status } : {}),
      ...(hasScoreFilter
        ? {
            aiStatus: 'DONE' as const,
            matchScore: {
              not: null,
              ...(input.minScore !== undefined ? { gte: input.minScore } : {}),
              ...(input.maxScore !== undefined ? { lte: input.maxScore } : {}),
            },
          }
        : {}),
    };

    const [rows, total] = await Promise.all([
      this.prisma.application.findMany({
        where,
        orderBy: [
          { matchScore: { sort: 'desc', nulls: 'last' } },
          { createdAt: 'asc' },
          { id: 'asc' },
        ],
        skip: (input.page - 1) * input.pageSize,
        take: input.pageSize,
        select: RECRUITER_APPLICATION_ITEM_SELECT,
      }),
      this.prisma.application.count({ where }),
    ]);

    return { rows, total };
  }

  /**
   * Read-only application detail for its job's recruiter (APP-05, OQ-12).
   * Works even if the CV is hidden or the candidate is locked.
   */
  findDetailForCompany(
    id: string,
    companyId: string,
  ): Promise<RecruiterApplicationDetailRow | null> {
    return this.prisma.application.findFirst({
      where: { id, job: { companyId, deletedAt: null } },
      select: {
        ...RECRUITER_APPLICATION_ITEM_SELECT,
        coverLetter: true,
        job: {
          select: {
            id: true,
            title: true,
            level: true,
            workMode: true,
            requiredSkills: true,
            niceToHaveSkills: true,
            requirements: true,
            description: true,
          },
        },
        cv: {
          select: {
            id: true,
            fileName: true,
            fileKey: true,
            aiStatus: true,
            parsed: true,
          },
        },
        history: {
          orderBy: [{ changedAt: 'asc' }, { id: 'asc' }],
          select: {
            fromStatus: true,
            toStatus: true,
            changedAt: true,
            changedBy: {
              select: { id: true, fullName: true, role: true },
            },
          },
        },
      },
    });
  }

  /**
   * APP-05 AC3 / UC-17: atomically marks a SUBMITTED application as REVIEWING
   * and records a history row; idempotent no-op for any other status.
   */
  openForCompany(
    id: string,
    companyId: string,
    recruiterId: string,
  ): Promise<RecruiterApplicationItemRow | null> {
    return this.prisma.$transaction(async (tx) => {
      const updatedRows = await tx.application.updateManyAndReturn({
        where: {
          id,
          status: 'SUBMITTED',
          job: { companyId, deletedAt: null },
        },
        data: { status: 'REVIEWING' },
        select: RECRUITER_APPLICATION_ITEM_SELECT,
      });

      const updated = updatedRows[0];
      if (updated) {
        await tx.applicationStatusHistory.create({
          data: {
            applicationId: updated.id,
            fromStatus: 'SUBMITTED',
            toStatus: 'REVIEWING',
            changedById: recruiterId,
          },
          select: { id: true },
        });
        return updated;
      }

      return tx.application.findFirst({
        where: { id, job: { companyId, deletedAt: null } },
        select: RECRUITER_APPLICATION_ITEM_SELECT,
      });
    });
  }

  /**
   * APP-05 AC1-AC2 / BR-05: atomically transitions an application to
   * SHORTLISTED, HIRED, or REJECTED and appends a history row.
   * Locks the application row (`FOR UPDATE OF a`) so concurrent `open`
   * (`SUBMITTED -> REVIEWING`) + `REJECTED` never returns a false 422.
   */
  changeStatusForCompany(input: {
    id: string;
    companyId: string;
    recruiterId: string;
    targetStatus: RecruiterTargetStatus;
  }): Promise<ChangeStatusResult> {
    return this.prisma.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<{ status: ApplicationStatus }[]>`
        SELECT a.status
        FROM applications a
        JOIN jobs j ON j.id = a.job_id
        WHERE a.id = ${input.id}::uuid
          AND j.company_id = ${input.companyId}::uuid
          AND j.deleted_at IS NULL
        FOR UPDATE OF a
      `;
      const existing = locked[0];
      if (!existing) {
        return { ok: false, reason: 'NOT_FOUND' };
      }

      if (
        !ALLOWED_RECRUITER_TRANSITIONS[existing.status].includes(
          input.targetStatus,
        )
      ) {
        return {
          ok: false,
          reason: 'INVALID_STATUS',
          currentStatus: existing.status,
        };
      }

      const updated = await tx.application.update({
        where: { id: input.id },
        data: { status: input.targetStatus },
        select: {
          ...RECRUITER_APPLICATION_ITEM_SELECT,
          candidate: { select: { id: true, fullName: true, email: true } },
          job: {
            select: {
              title: true,
              company: { select: { name: true } },
            },
          },
        },
      });

      await tx.applicationStatusHistory.create({
        data: {
          applicationId: updated.id,
          fromStatus: existing.status,
          toStatus: input.targetStatus,
          changedById: input.recruiterId,
        },
        select: { id: true },
      });

      const { candidate, job, ...rest } = updated;
      return {
        ok: true,
        application: {
          ...rest,
          candidate: { id: candidate.id, fullName: candidate.fullName },
        },
        candidateEmail: candidate.email,
        candidateName: candidate.fullName,
        jobTitle: job.title,
        companyName: job.company.name,
      };
    });
  }

  /**
   * APP-06 AC2: rejects a single application belonging to `jobId` inside its
   * own transaction with row lock (`FOR UPDATE`), recording history.
   */
  rejectSingleInJob(input: {
    id: string;
    jobId: string;
    recruiterId: string;
  }): Promise<BulkRejectSingleResult> {
    return this.prisma.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<{ status: ApplicationStatus }[]>`
        SELECT status
        FROM applications
        WHERE id = ${input.id}::uuid
          AND job_id = ${input.jobId}::uuid
        FOR UPDATE
      `;
      const existing = locked[0];
      if (!existing) {
        return { ok: false, reason: 'NOT_IN_JOB', status: null };
      }

      if (!ALLOWED_RECRUITER_TRANSITIONS[existing.status].includes('REJECTED')) {
        return { ok: false, reason: 'FINAL_STATUS', status: existing.status };
      }

      const updated = await tx.application.update({
        where: { id: input.id },
        data: { status: 'REJECTED' },
        select: {
          id: true,
          candidate: { select: { email: true, fullName: true } },
          job: {
            select: {
              title: true,
              company: { select: { name: true } },
            },
          },
        },
      });

      await tx.applicationStatusHistory.create({
        data: {
          applicationId: updated.id,
          fromStatus: existing.status,
          toStatus: 'REJECTED',
          changedById: input.recruiterId,
        },
        select: { id: true },
      });

      return {
        ok: true,
        candidateEmail: updated.candidate.email,
        candidateName: updated.candidate.fullName,
        jobTitle: updated.job.title,
        companyName: updated.job.company.name,
      };
    });
  }
}
