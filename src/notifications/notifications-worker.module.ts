import { Module } from '@nestjs/common';
import { EmailProcessor } from './email.processor.js';
import { MAIL_SENDER } from './mail-sender.interface.js';
import { SmtpMailSender } from './smtp-mail.sender.js';

/** Worker-only module registering `EmailProcessor` (imported by `WorkerProcessorsModule`). */
@Module({
  providers: [
    { provide: MAIL_SENDER, useClass: SmtpMailSender },
    EmailProcessor,
  ],
})
export class NotificationsWorkerModule {}
