import { InjectQueue } from '@nestjs/bullmq';
import { Injectable, Logger } from '@nestjs/common';
import type { Queue } from 'bullmq';
import { buildJobId, QUEUE_NAMES } from '../queue/queue.constants.js';
import type { EmailJobData } from './email.templates.js';

export interface ApplicationSubmittedEmailInput {
  applicationId: string;
  jobTitle: string;
  companyName: string;
  recruiterEmail: string;
  recruiterName: string;
  candidateEmail: string;
  candidateName: string;
}

/**
 * Enqueues notification emails onto the `email` BullMQ queue. Enqueue failures
 * are logged and swallowed so primary API mutations still succeed (NFR-04).
 */
@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);

  constructor(
    @InjectQueue(QUEUE_NAMES.EMAIL)
    private readonly emailQueue: Queue<EmailJobData>,
  ) {}

  async enqueueApplicationSubmitted(
    input: ApplicationSubmittedEmailInput,
  ): Promise<void> {
    const jobs: Array<{ name: string; data: EmailJobData; jobId: string }> = [
      {
        name: 'noti-01',
        jobId: buildJobId('email', 'noti01', input.applicationId),
        data: {
          type: 'APPLICATION_SUBMITTED_RECRUITER',
          to: input.recruiterEmail,
          recruiterName: input.recruiterName,
          candidateName: input.candidateName,
          jobTitle: input.jobTitle,
          companyName: input.companyName,
          applicationId: input.applicationId,
        },
      },
      {
        name: 'noti-02',
        jobId: buildJobId('email', 'noti02', input.applicationId),
        data: {
          type: 'APPLICATION_SUBMITTED_CANDIDATE',
          to: input.candidateEmail,
          candidateName: input.candidateName,
          jobTitle: input.jobTitle,
          companyName: input.companyName,
          applicationId: input.applicationId,
        },
      },
    ];

    for (const job of jobs) {
      try {
        await this.emailQueue.add(job.name, job.data, { jobId: job.jobId });
      } catch (error) {
        this.logger.warn(
          { err: error, jobId: job.jobId, emailType: job.data.type },
          'Failed to enqueue notification email',
        );
      }
    }
  }
}
