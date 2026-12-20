import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Inject } from '@nestjs/common';
import type { Job } from 'bullmq';
import { QUEUE_NAMES } from '../queue/queue.constants.js';
import {
  renderEmailTemplate,
  type EmailJobData,
} from './email.templates.js';
import { MAIL_SENDER, type MailSender } from './mail-sender.interface.js';

/** Worker processor consuming the `email` queue (S3-06, NOTI-01, NOTI-02). */
@Processor(QUEUE_NAMES.EMAIL)
export class EmailProcessor extends WorkerHost {
  constructor(
    @Inject(MAIL_SENDER) private readonly mailSender: MailSender,
  ) {
    super();
  }

  async process(job: Job<EmailJobData>): Promise<void> {
    const rendered = renderEmailTemplate(job.data);
    await this.mailSender.send({
      to: job.data.to,
      ...rendered,
    });
  }
}
