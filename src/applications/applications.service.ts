import { InjectQueue } from '@nestjs/bullmq';
import { Inject, Injectable, Logger } from '@nestjs/common';
import type { Queue } from 'bullmq';
import type { Redis } from 'ioredis';
import { formatDateOnly, todayVn } from '../common/date-vn.js';
import { CompaniesRepository } from '../companies/companies.repository.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { buildJobId, QUEUE_NAMES } from '../queue/queue.constants.js';
import { REDIS } from '../redis/redis.module.js';
import {
  DEFAULT_DOWNLOAD_URL_TTL_SECONDS,
  StorageService,
} from '../storage/storage.service.js';
import type { ApplicationScoreJobData } from './application-score.processor.js';
import {
  MAX_JOB_RESCORE_ALL_PER_DAY,
  MAX_SINGLE_RESCORE_PER_DAY,
  toCandidateApplicationResponse,
  toRecruiterApplicationDetail,
  toRecruiterApplicationItem,
  type BulkRejectBody,
  type BulkRejectResponse,
  type CandidateApplicationListResponse,
  type CandidateApplicationResponse,
  type ChangeApplicationStatusBody,
  type JobApplicationsQuery,
  type MyApplicationsQuery,
  type RecruiterApplicationDetailResponse,
  type RecruiterApplicationItemResponse,
  type RecruiterApplicationListResponse,
  type RescoreApplicationResponse,
  type RescoreJobApplicationsResponse,
  type SubmitApplicationBody,
} from './application.schemas.js';
import { ApplicationsErrors } from './applications.errors.js';
import { ApplicationsRepository } from './applications.repository.js';

const DEFAULT_PAGE = 1;
const DEFAULT_PAGE_SIZE = 20;
const BATCH_RESCORE_LOW_PRIORITY = 10;
const BATCH_ENQUEUE_CHUNK_SIZE = 100;

/**
 * Candidate & recruiter application workflows (APP-01..06, AI-02 AC3, JOB-03 AC6).
 * Throws `AppError`; knows nothing of HTTP.
 */
@Injectable()
export class ApplicationsService {
  private readonly logger = new Logger(ApplicationsService.name);

  constructor(
    private readonly applications: ApplicationsRepository,
    private readonly companies: CompaniesRepository,
    private readonly notifications: NotificationsService,
    private readonly storage: StorageService,
    @InjectQueue(QUEUE_NAMES.APPLICATION_SCORE)
    private readonly scoreQueue: Queue<ApplicationScoreJobData>,
    @Inject(REDIS) private readonly redis: Redis,
  ) {}

  /** APP-01 / UC-11: submits a candidate application for an open job. */
  async submitApplication(
    candidateId: string,
    jobId: string,
    body: SubmitApplicationBody,
  ): Promise<CandidateApplicationResponse> {
    const job = await this.applications.findJobForApply(jobId);
    if (!job) {
      throw ApplicationsErrors.jobNotFound();
    }

    if (job.status !== 'OPEN' || formatDateOnly(job.deadline) < todayVn()) {
      throw ApplicationsErrors.jobNotOpen();
    }

    const coverLetter =
      body.coverLetter && body.coverLetter.length > 0 ? body.coverLetter : null;

    const result = await this.applications.createWithHistory({
      jobId: job.id,
      candidateId,
      cvId: body.cvId,
      coverLetter,
    });
    if (!result.ok) {
      if (result.reason === 'CV_NOT_FOUND') {
        throw ApplicationsErrors.cvNotFound();
      }
      throw ApplicationsErrors.alreadyApplied();
    }

    await Promise.all([
      this.safeEnqueueScore({
        applicationId: result.application.id,
        force: false,
      }),
      this.notifications.enqueueApplicationSubmitted({
        applicationId: result.application.id,
        jobTitle: job.title,
        companyName: job.companyName,
        recruiterEmail: job.recruiterEmail,
        recruiterName: job.recruiterName,
        candidateEmail: result.candidateEmail,
        candidateName: result.candidateName,
      }),
    ]);

    return toCandidateApplicationResponse(result.application);
  }

  /** APP-02: lists the authenticated candidate's own applications. */
  async listMyApplications(
    candidateId: string,
    query: MyApplicationsQuery,
  ): Promise<CandidateApplicationListResponse> {
    const page = query.page ?? DEFAULT_PAGE;
    const pageSize = query.pageSize ?? DEFAULT_PAGE_SIZE;

    const { rows, total } = await this.applications.findByCandidate({
      candidateId,
      status: query.status,
      page,
      pageSize,
    });

    return {
      data: rows.map(toCandidateApplicationResponse),
      meta: { page, pageSize, total },
    };
  }

  /** APP-03 / UC-13: withdraws an application still in SUBMITTED or REVIEWING. */
  async withdrawApplication(
    candidateId: string,
    applicationId: string,
  ): Promise<CandidateApplicationResponse> {
    const result = await this.applications.withdrawForCandidate(
      applicationId,
      candidateId,
    );
    if (!result.ok) {
      if (result.reason === 'NOT_FOUND') {
        throw ApplicationsErrors.applicationNotFound();
      }
      throw ApplicationsErrors.invalidStatusTransition(result.currentStatus);
    }

    return toCandidateApplicationResponse(result.application);
  }

  /** APP-04 / UC-17: lists applications for a recruiter-owned job, ranked by AI match score. */
  async listJobApplications(
    recruiterId: string,
    jobId: string,
    query: JobApplicationsQuery,
  ): Promise<RecruiterApplicationListResponse> {
    const company = await this.companies.findByOwnerId(recruiterId);
    if (!company || !(await this.applications.ownsJob(jobId, company.id))) {
      throw ApplicationsErrors.jobNotFound();
    }

    const page = query.page ?? DEFAULT_PAGE;
    const pageSize = query.pageSize ?? DEFAULT_PAGE_SIZE;

    const { rows, total } = await this.applications.findByJobForRecruiter({
      jobId,
      status: query.status,
      minScore: query.minScore,
      maxScore: query.maxScore,
      page,
      pageSize,
    });

    return {
      data: rows.map(toRecruiterApplicationItem),
      meta: { page, pageSize, total },
    };
  }

  /**
   * APP-05 / UC-17: read-only application detail for recruiter, with a fresh
   * 15-minute presigned CV download URL and `isStale` detection (OQ-12, OQ-14).
   */
  async getApplicationDetail(
    recruiterId: string,
    applicationId: string,
  ): Promise<RecruiterApplicationDetailResponse> {
    const company = await this.companies.findByOwnerId(recruiterId);
    if (!company) {
      throw ApplicationsErrors.applicationNotFound();
    }

    const row = await this.applications.findDetailForCompany(
      applicationId,
      company.id,
    );
    if (!row) {
      throw ApplicationsErrors.applicationNotFound();
    }

    const expiresAt = new Date(
      Date.now() + DEFAULT_DOWNLOAD_URL_TTL_SECONDS * 1000,
    ).toISOString();
    const downloadUrl = await this.storage.getDownloadUrl({
      key: row.cv.fileKey,
      fileName: row.cv.fileName,
      expiresInSeconds: DEFAULT_DOWNLOAD_URL_TTL_SECONDS,
    });

    return toRecruiterApplicationDetail(row, downloadUrl, expiresAt);
  }

  /**
   * APP-05 AC3 / UC-17: transitions SUBMITTED -> REVIEWING on first open;
   * idempotent no-op for other statuses; does not send email.
   */
  async openApplication(
    recruiterId: string,
    applicationId: string,
  ): Promise<RecruiterApplicationItemResponse> {
    const company = await this.companies.findByOwnerId(recruiterId);
    if (!company) {
      throw ApplicationsErrors.applicationNotFound();
    }

    const row = await this.applications.openForCompany(
      applicationId,
      company.id,
      recruiterId,
    );
    if (!row) {
      throw ApplicationsErrors.applicationNotFound();
    }

    return toRecruiterApplicationItem(row);
  }

  /**
   * APP-05 AC1-AC2 / BR-05 / NOTI-03: changes status to SHORTLISTED, HIRED, or
   * REJECTED, records history, and enqueues NOTI-03 email to the candidate.
   */
  async changeApplicationStatus(
    recruiterId: string,
    applicationId: string,
    body: ChangeApplicationStatusBody,
  ): Promise<RecruiterApplicationItemResponse> {
    const company = await this.companies.findByOwnerId(recruiterId);
    if (!company) {
      throw ApplicationsErrors.applicationNotFound();
    }

    const result = await this.applications.changeStatusForCompany({
      id: applicationId,
      companyId: company.id,
      recruiterId,
      targetStatus: body.status,
    });
    if (!result.ok) {
      if (result.reason === 'NOT_FOUND') {
        throw ApplicationsErrors.applicationNotFound();
      }
      throw ApplicationsErrors.invalidStatusTransition(result.currentStatus);
    }

    await this.notifications.enqueueApplicationStatusChanged({
      applicationId: result.application.id,
      jobTitle: result.jobTitle,
      companyName: result.companyName,
      candidateEmail: result.candidateEmail,
      candidateName: result.candidateName,
      newStatus: body.status,
    });

    return toRecruiterApplicationItem(result.application);
  }

  /**
   * APP-06 / UC-17 A5: rejects up to 100 applications of a recruiter-owned job,
   * each in its own transaction with history + NOTI-03 email; skips final or
   * non-matching IDs without leaking applications of other jobs.
   */
  async bulkRejectApplications(
    recruiterId: string,
    jobId: string,
    body: BulkRejectBody,
  ): Promise<BulkRejectResponse> {
    const company = await this.companies.findByOwnerId(recruiterId);
    if (!company || !(await this.applications.ownsJob(jobId, company.id))) {
      throw ApplicationsErrors.jobNotFound();
    }

    const rejected: string[] = [];
    const skipped: BulkRejectResponse['skipped'] = [];

    for (const id of body.applicationIds) {
      const outcome = await this.applications.rejectSingleInJob({
        id,
        jobId,
        recruiterId,
      });
      if (!outcome.ok) {
        skipped.push({ id, reason: outcome.reason, status: outcome.status });
        continue;
      }

      rejected.push(id);
      await this.notifications.enqueueApplicationStatusChanged({
        applicationId: id,
        jobTitle: outcome.jobTitle,
        companyName: outcome.companyName,
        candidateEmail: outcome.candidateEmail,
        candidateName: outcome.candidateName,
        newStatus: 'REJECTED',
      });
    }

    return { rejected, skipped };
  }

  /**
   * AI-02 AC3 / UC-18: rescores a single application (3/day per application).
   */
  async rescoreApplication(
    recruiterId: string,
    applicationId: string,
  ): Promise<RescoreApplicationResponse> {
    const company = await this.companies.findByOwnerId(recruiterId);
    if (!company) {
      throw ApplicationsErrors.applicationNotFound();
    }

    const app = await this.applications.findAiStatusForCompany(
      applicationId,
      company.id,
    );
    if (!app) {
      throw ApplicationsErrors.applicationNotFound();
    }
    if (app.aiStatus === 'PENDING' || app.aiStatus === 'PROCESSING') {
      throw ApplicationsErrors.aiTaskInProgress();
    }

    const rateKey = `app:rescore:${applicationId}:${todayVn()}`;
    if (!(await this.tryConsumeDailyQuota(rateKey, MAX_SINGLE_RESCORE_PER_DAY))) {
      throw ApplicationsErrors.rescoreLimitReached();
    }

    let updated: boolean;
    try {
      updated = await this.applications.resetSingleForRescore(
        applicationId,
        company.id,
      );
    } catch (error) {
      await this.refundDailyQuota(rateKey);
      throw error;
    }
    if (!updated) {
      await this.refundDailyQuota(rateKey);
      throw ApplicationsErrors.aiTaskInProgress();
    }

    await this.safeEnqueueScore(
      { applicationId, force: true },
      buildJobId('score', applicationId, 're', String(Date.now())),
    );
    return { id: applicationId, aiStatus: 'PENDING' };
  }

  /**
   * JOB-03 AC6: rescores all active, non-in-progress applications of a job
   * (1/day per job, enqueued at low priority).
   */
  async rescoreJobApplications(
    recruiterId: string,
    jobId: string,
  ): Promise<RescoreJobApplicationsResponse> {
    const company = await this.companies.findByOwnerId(recruiterId);
    if (!company || !(await this.applications.ownsJob(jobId, company.id))) {
      throw ApplicationsErrors.jobNotFound();
    }

    const rateKey = `job:rescore-all:${jobId}:${todayVn()}`;
    if (!(await this.tryConsumeDailyQuota(rateKey, MAX_JOB_RESCORE_ALL_PER_DAY))) {
      throw ApplicationsErrors.rescoreAllLimitReached();
    }

    let ids: string[];
    try {
      ids = await this.applications.resetJobApplicationsForRescore(jobId);
    } catch (error) {
      await this.refundDailyQuota(rateKey);
      throw error;
    }
    if (ids.length === 0) {
      await this.refundDailyQuota(rateKey);
      return { queuedCount: 0 };
    }

    const ts = String(Date.now());
    for (let i = 0; i < ids.length; i += BATCH_ENQUEUE_CHUNK_SIZE) {
      const chunk = ids.slice(i, i + BATCH_ENQUEUE_CHUNK_SIZE);
      try {
        await this.scoreQueue.addBulk(
          chunk.map((applicationId) => ({
            name: 'score-application',
            data: { applicationId, force: true },
            opts: {
              jobId: buildJobId('score', applicationId, 'batch', ts),
              priority: BATCH_RESCORE_LOW_PRIORITY,
            },
          })),
        );
      } catch (error) {
        this.logger.warn(
          { err: error, jobId, chunkSize: chunk.length },
          'Failed to bulk-enqueue application-score jobs',
        );
      }
    }

    return { queuedCount: ids.length };
  }

  private async tryConsumeDailyQuota(
    rateKey: string,
    limit: number,
  ): Promise<boolean> {
    const count = await this.redis.incr(rateKey);
    if (count === 1) {
      await this.redis.expire(rateKey, 25 * 3_600);
    }
    if (count > limit) {
      await this.refundDailyQuota(rateKey);
      return false;
    }
    return true;
  }

  private async refundDailyQuota(rateKey: string): Promise<void> {
    await this.redis.decr(rateKey).catch(() => undefined);
  }

  private async safeEnqueueScore(
    data: ApplicationScoreJobData,
    jobId: string = buildJobId('score', data.applicationId),
  ): Promise<void> {
    try {
      await this.scoreQueue.add('score-application', data, { jobId });
    } catch (error) {
      this.logger.warn(
        { err: error, applicationId: data.applicationId, jobId },
        'Failed to enqueue application-score job',
      );
    }
  }
}
