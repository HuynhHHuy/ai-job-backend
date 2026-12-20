export const MAIL_SENDER = Symbol('MAIL_SENDER');

export interface MailMessage {
  to: string;
  subject: string;
  text: string;
  html: string;
}

/** Transport abstraction: Mailpit SMTP locally, Resend in production (S3-06). */
export interface MailSender {
  send(message: MailMessage): Promise<void>;
}
