import { InjectQueue } from '@nestjs/bullmq';
import { Injectable, Logger } from '@nestjs/common';
import type { Queue } from 'bullmq';
import { computeJobContentHash } from '../ai/prompts/application-match.prompt.js';
import type { AuthUser } from '../auth/decorators/current-user.decorator.js';
import { formatDateOnly, parseDateOnly, todayVn } from '../common/date-vn.js';
import type { ErrorDetail } from '../common/errors/app-error.js';
import { CompaniesRepository } from '../companies/companies.repository.js';
import { buildJobId, QUEUE_NAMES } from '../queue/queue.constants.js';
import type { JobEmbedJobData } from './job-embed.processor.js';
import {
  toPublicJobDetailResponse,
  toRecruiterJobDetailResponse,
  toRecruiterJobResponse,
  type CreateJobBody,
  type JobRow,
  type MyJobsQuery,
  type PublicJobDetailResponse,
  type RecruiterJobDetailResponse,
  type RecruiterJobListResponse,
  type RecruiterJobResponse,
  type UpdateJobBody,
} from './job.schemas.js';
import { JobsErrors } from './jobs.errors.js';
import { JobsRepository, type UpdateJobData } from './jobs.repository.js';

/** Normalizes skills to lowercase and deduplicates while preserving order (JOB-02 AC4). */
export function normalizeSkills(skills: readonly string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const raw of skills) {
    const normalized = raw.trim().toLowerCase();
    if (normalized.length > 0 && !seen.has(normalized)) {
      seen.add(normalized);
      result.push(normalized);
    }
  }
  return result;
}

interface CrossFieldInput {
  requiredSkills: string[];
  niceToHaveSkills: string[];
  salaryMin: number | null;
  salaryMax: number | null;
  /** Checked against `todayVn()` only when present (POST always; PATCH only if provided). */
  deadlineToCheck?: string;
}

function validateJobInvariants(
  input: CrossFieldInput,
  today: string,
): ErrorDetail[] {
  const details: ErrorDetail[] = [];

  if (
    input.salaryMin !== null &&
    input.salaryMax !== null &&
    input.salaryMin > input.salaryMax
  ) {
    details.push({
      field: 'salaryMax',
      message: 'Lương tối đa phải lớn hơn hoặc bằng lương tối thiểu',
    });
  }

  if (input.deadlineToCheck !== undefined && input.deadlineToCheck < today) {
    details.push({
      field: 'deadline',
      message: 'Hạn nộp phải từ hôm nay trở đi',
    });
  }

  const requiredSet = new Set(input.requiredSkills);
  const overlapping = input.niceToHaveSkills.filter((skill) =>
    requiredSet.has(skill),
  );
  if (overlapping.length > 0) {
    details.push({
      field: 'niceToHaveSkills',
      message: `Kỹ năng cộng điểm không được trùng với kỹ năng bắt buộc (${overlapping.join(', ')})`,
    });
  }

  return details;
}

/**
 * Job creation, editing, and recruiter detail (JOB-02, JOB-03, api-spec.md
 * section 3.4). Throws `AppError`; knows nothing of HTTP.
 */
@Injectable()
export class JobsService {
  private readonly logger = new Logger(JobsService.name);

  constructor(
    private readonly jobs: JobsRepository,
    private readonly companies: CompaniesRepository,
    @InjectQueue(QUEUE_NAMES.JOB_EMBED)
    private readonly embedQueue: Queue<JobEmbedJobData>,
  ) {}

  /** JOB-02: creates a new job in `DRAFT` status. */
  async createJob(
    userId: string,
    body: CreateJobBody,
  ): Promise<RecruiterJobResponse> {
    const company = await this.companies.findByOwnerId(userId);
    if (!company) {
      throw JobsErrors.companyRequired();
    }

    const requiredSkills = normalizeSkills(body.requiredSkills);
    const niceToHaveSkills = normalizeSkills(body.niceToHaveSkills ?? []);
    const salaryMin = body.salaryMin ?? null;
    const salaryMax = body.salaryMax ?? null;
    const today = todayVn();

    const details = validateJobInvariants(
      {
        requiredSkills,
        niceToHaveSkills,
        salaryMin,
        salaryMax,
        deadlineToCheck: body.deadline,
      },
      today,
    );
    if (details.length > 0) {
      throw JobsErrors.validationError(details);
    }

    const job = await this.jobs.create({
      companyId: company.id,
      createdById: userId,
      title: body.title,
      description: body.description,
      requirements: body.requirements,
      requiredSkills,
      niceToHaveSkills,
      location: body.location,
      workMode: body.workMode,
      level: body.level,
      salaryMin,
      salaryMax,
      currency: body.currency ?? 'VND',
      deadline: parseDateOnly(body.deadline),
    });

    return toRecruiterJobResponse(job, undefined, today);
  }

  /**
   * JOB-03: edits a job in any status (including CLOSED to extend deadline
   * before reopening). Validates all invariants against the merged result;
   * `deadline` is only checked against `todayVn()` when provided in the body.
   */
  async updateJob(
    userId: string,
    jobId: string,
    body: UpdateJobBody,
  ): Promise<RecruiterJobDetailResponse> {
    const existing = await this.findOwnedJobOrThrow(userId, jobId);
    const today = todayVn();

    const requiredSkills =
      body.requiredSkills !== undefined
        ? normalizeSkills(body.requiredSkills)
        : existing.requiredSkills;
    const niceToHaveSkills =
      body.niceToHaveSkills !== undefined
        ? normalizeSkills(body.niceToHaveSkills)
        : existing.niceToHaveSkills;
    const salaryMin =
      body.salaryMin !== undefined ? body.salaryMin : existing.salaryMin;
    const salaryMax =
      body.salaryMax !== undefined ? body.salaryMax : existing.salaryMax;

    const details = validateJobInvariants(
      {
        requiredSkills,
        niceToHaveSkills,
        salaryMin,
        salaryMax,
        deadlineToCheck: body.deadline,
      },
      today,
    );
    if (details.length > 0) {
      throw JobsErrors.validationError(details);
    }

    const updateData: UpdateJobData = {};
    if (body.title !== undefined) updateData.title = body.title;
    if (body.description !== undefined)
      updateData.description = body.description;
    if (body.requirements !== undefined)
      updateData.requirements = body.requirements;
    if (body.requiredSkills !== undefined)
      updateData.requiredSkills = requiredSkills;
    if (body.niceToHaveSkills !== undefined)
      updateData.niceToHaveSkills = niceToHaveSkills;
    if (body.location !== undefined) updateData.location = body.location;
    if (body.workMode !== undefined) updateData.workMode = body.workMode;
    if (body.level !== undefined) updateData.level = body.level;
    if (body.salaryMin !== undefined) updateData.salaryMin = body.salaryMin;
    if (body.salaryMax !== undefined) updateData.salaryMax = body.salaryMax;
    if (body.currency !== undefined) updateData.currency = body.currency;
    if (body.deadline !== undefined) {
      // Only touch deadline if provided; keeps existing expired deadline intact when editing other fields.
      const existingDeadline = formatDateOnly(existing.deadline);
      if (body.deadline !== existingDeadline) {
        updateData.deadline = parseDateOnly(body.deadline);
      }
    }

    const contentChanged =
      computeJobContentHash({ ...existing, ...updateData }) !==
      computeJobContentHash(existing);
    if (contentChanged) {
      // Same write as the edit: search skips the old vector at once, and
      // maintenance finds the job if the enqueue or the AI call fails.
      updateData.embeddingModel = null;
      updateData.embeddingHash = null;
    }

    const updated = await this.jobs.updateForCompany(
      existing.id,
      existing.companyId,
      existing.updatedAt,
      updateData,
    );
    if (!updated) {
      const stillThere = await this.jobs.findByIdForCompany(
        existing.id,
        existing.companyId,
      );
      throw stillThere ? JobsErrors.jobModified() : JobsErrors.jobNotFound();
    }
    if (contentChanged && updated.status === 'OPEN') {
      await this.enqueueEmbedding(updated);
    }
    const counts = await this.jobs.getApplicationCounts([updated.id]);
    return toRecruiterJobDetailResponse(updated, counts.get(updated.id), today);
  }

  /** JOB-04: lists recruiter's own jobs with total/new application counts and `isExpired`. */
  async listMyJobs(
    userId: string,
    query: MyJobsQuery,
  ): Promise<RecruiterJobListResponse> {
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 20;
    const company = await this.companies.findByOwnerId(userId);
    if (!company) {
      return { data: [], meta: { page, pageSize, total: 0 } };
    }

    const { rows, total } = await this.jobs.findByCompany({
      companyId: company.id,
      status: query.status,
      page,
      pageSize,
    });
    const counts = await this.jobs.getApplicationCounts(rows.map((r) => r.id));
    const today = todayVn();

    return {
      data: rows.map((row) =>
        toRecruiterJobResponse(row, counts.get(row.id), today),
      ),
      meta: { page, pageSize, total },
    };
  }

  /** JOB-03 / JOB-03 AC6: recruiter's own job detail with live application counts. */
  async getMyJob(
    userId: string,
    jobId: string,
  ): Promise<RecruiterJobDetailResponse> {
    const job = await this.findOwnedJobOrThrow(userId, jobId);
    const counts = await this.jobs.getApplicationCounts([job.id]);
    return toRecruiterJobDetailResponse(job, counts.get(job.id));
  }

  /**
   * JOB-06: public job detail for guests, candidates, or any role.
   * DRAFT, hidden, or soft-deleted jobs answer 404 JOB_NOT_FOUND.
   */
  async getPublicJob(
    jobId: string,
    viewer?: AuthUser,
  ): Promise<PublicJobDetailResponse> {
    const job = await this.jobs.findPublicById(jobId);
    if (!job) {
      throw JobsErrors.jobNotFound();
    }

    const viewerHasApplied =
      viewer?.role === 'CANDIDATE'
        ? await this.jobs.hasCandidateApplied(job.id, viewer.id)
        : null;

    return toPublicJobDetailResponse(job, viewerHasApplied);
  }

  /** JOB-03 / BR-04: DRAFT → OPEN; records publishedAt once; deadline ≥ today VN. */
  async publishJob(
    userId: string,
    jobId: string,
  ): Promise<RecruiterJobResponse> {
    const job = await this.findOwnedJobOrThrow(userId, jobId);
    if (job.status !== 'DRAFT') {
      throw JobsErrors.invalidStatusTransition(job.status);
    }

    const today = todayVn();
    if (formatDateOnly(job.deadline) < today) {
      throw JobsErrors.jobDeadlinePassed();
    }

    const updated = await this.jobs.updateStatusForCompany(
      job.id,
      job.companyId,
      'DRAFT',
      'OPEN',
      new Date(),
    );
    if (!updated) {
      throw await this.classifyTransitionConflict(job.id, job.companyId);
    }
    await this.enqueueEmbedding(updated);
    const counts = await this.jobs.getApplicationCounts([updated.id]);
    return toRecruiterJobResponse(updated, counts.get(updated.id), today);
  }

  /** JOB-03 AC1 / BR-04: OPEN → CLOSED. */
  async closeJob(userId: string, jobId: string): Promise<RecruiterJobResponse> {
    const job = await this.findOwnedJobOrThrow(userId, jobId);
    if (job.status !== 'OPEN') {
      throw JobsErrors.invalidStatusTransition(job.status);
    }

    const updated = await this.jobs.updateStatusForCompany(
      job.id,
      job.companyId,
      'OPEN',
      'CLOSED',
    );
    if (!updated) {
      throw await this.classifyTransitionConflict(job.id, job.companyId);
    }
    const counts = await this.jobs.getApplicationCounts([updated.id]);
    return toRecruiterJobResponse(updated, counts.get(updated.id));
  }

  /**
   * JOB-03 AC5 / BR-04: CLOSED → OPEN when deadline ≥ today VN.
   * Preserves the original `publishedAt` timestamp (erd.md section 3).
   */
  async reopenJob(
    userId: string,
    jobId: string,
  ): Promise<RecruiterJobResponse> {
    const job = await this.findOwnedJobOrThrow(userId, jobId);
    if (job.status !== 'CLOSED') {
      throw JobsErrors.invalidStatusTransition(job.status);
    }

    const today = todayVn();
    if (formatDateOnly(job.deadline) < today) {
      throw JobsErrors.jobDeadlinePassed();
    }

    const updated = await this.jobs.updateStatusForCompany(
      job.id,
      job.companyId,
      'CLOSED',
      'OPEN',
    );
    if (!updated) {
      throw await this.classifyTransitionConflict(job.id, job.companyId);
    }
    await this.enqueueEmbedding(updated);
    const counts = await this.jobs.getApplicationCounts([updated.id]);
    return toRecruiterJobResponse(updated, counts.get(updated.id), today);
  }

  /** JOB-03 AC3: soft-deletes a job unless it already has applications. */
  async deleteJob(userId: string, jobId: string): Promise<void> {
    const job = await this.findOwnedJobOrThrow(userId, jobId);
    if (await this.jobs.hasApplications(job.id)) {
      throw JobsErrors.jobHasApplications();
    }
    const deleted = await this.jobs.softDeleteForCompany(
      job.id,
      job.companyId,
      new Date(),
    );
    if (!deleted) {
      throw JobsErrors.jobNotFound();
    }
  }

  /**
   * Embeds in the background (AI-03 AC1). A failed enqueue must not fail the
   * request: the job stays findable by keyword and maintenance retries.
   */
  private async enqueueEmbedding(job: JobRow): Promise<void> {
    try {
      await this.embedQueue.add(
        'embed-job',
        { jobId: job.id },
        // One BullMQ job per version, so an edit is never dropped as a duplicate.
        { jobId: buildJobId('embed', job.id, String(job.updatedAt.getTime())) },
      );
    } catch (error) {
      this.logger.warn(
        { err: error, jobId: job.id },
        'Failed to enqueue job-embed',
      );
    }
  }

  /** Distinguishes a concurrent delete (404) from a concurrent status change (422). */
  private async classifyTransitionConflict(jobId: string, companyId: string) {
    const latest = await this.jobs.findByIdForCompany(jobId, companyId);
    return latest
      ? JobsErrors.invalidStatusTransition(latest.status)
      : JobsErrors.jobNotFound();
  }

  private async findOwnedJobOrThrow(userId: string, jobId: string) {
    const company = await this.companies.findByOwnerId(userId);
    if (!company) {
      throw JobsErrors.jobNotFound();
    }
    const job = await this.jobs.findByIdForCompany(jobId, company.id);
    if (!job) {
      throw JobsErrors.jobNotFound();
    }
    return job;
  }
}
