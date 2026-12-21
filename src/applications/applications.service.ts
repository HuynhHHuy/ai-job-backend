import { InjectQueue } from '@nestjs/bullmq';
import { Injectable, Logger } from '@nestjs/common';
import type { Queue } from 'bullmq';
import { formatDateOnly, todayVn } from '../common/date-vn.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { buildJobId, QUEUE_NAMES } from '../queue/queue.constants.js';
import type { ApplicationScoreJobData } from './application-score.processor.js';
import {
  toCandidateApplicationResponse,
  type CandidateApplicationListResponse,
  type CandidateApplicationResponse,
  type MyApplicationsQuery,
  type SubmitApplicationBody,
} from './application.schemas.js';
import { ApplicationsErrors } from './applications.errors.js';
import { ApplicationsRepository } from './applications.repository.js';

const DEFAULT_PAGE = 1;
const DEFAULT_PAGE_SIZE = 20;

/**
 * Candidate application workflows: submit, list, and withdraw (APP-01..03).
 * Throws `AppError`; knows nothing of HTTP.
 */
@Injectable()
export class ApplicationsService {
  private readonly logger = new Logger(ApplicationsService.name);

  constructor(
    private readonly applications: ApplicationsRepository,
    private readonly notifications: NotificationsService,
    @InjectQueue(QUEUE_NAMES.APPLICATION_SCORE)
    private readonly scoreQueue: Queue<ApplicationScoreJobData>,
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

  private async safeEnqueueScore(data: ApplicationScoreJobData): Promise<void> {
    const jobId = buildJobId('score', data.applicationId);
    try {
      await this.scoreQueue.add('score-application', data, { jobId });
    } catch (error) {
      this.logger.warn(
        { err: error, applicationId: data.applicationId, jobId },
        'Failed to enqueue application-score job',
      );
    }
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
}
