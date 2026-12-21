import type { Job, Queue } from 'bullmq';
import { describe, expect, it, vi } from 'vitest';
import { EmailProcessor } from './email.processor.js';
import { renderEmailTemplate, type EmailJobData } from './email.templates.js';
import type { MailSender } from './mail-sender.interface.js';
import { NotificationsService } from './notifications.service.js';

describe('Notifications (S3-06)', () => {
  it('renders NOTI-01 and NOTI-02 templates and escapes HTML', () => {
    const recruiterMail = renderEmailTemplate({
      type: 'APPLICATION_SUBMITTED_RECRUITER',
      to: 'hr@acme.vn',
      recruiterName: 'HR <Team>',
      candidateName: 'An & Bình',
      jobTitle: 'Backend "Senior"',
      companyName: 'Acme',
      applicationId: 'app-1',
    });
    expect(recruiterMail.subject).toContain('Backend "Senior"');
    expect(recruiterMail.html).toContain('HR &lt;Team&gt;');
    expect(recruiterMail.html).toContain('An &amp; Bình');

    const candidateMail = renderEmailTemplate({
      type: 'APPLICATION_SUBMITTED_CANDIDATE',
      to: 'an@example.com',
      candidateName: 'An',
      jobTitle: 'Backend',
      companyName: 'Acme',
      applicationId: 'app-1',
    });
    expect(candidateMail.subject).toContain('Đã nhận đơn ứng tuyển');
    expect(candidateMail.text).toContain('Đơn của tôi');
  });

  it('enqueues NOTI-01 and NOTI-02 with colon-free jobIds and swallows queue errors (NFR-04)', async () => {
    const add = vi.fn().mockResolvedValue(undefined);
    const service = new NotificationsService({
      add,
    } as unknown as Queue<EmailJobData>);

    await service.enqueueApplicationSubmitted({
      applicationId: 'app-1',
      jobTitle: 'Backend',
      companyName: 'Acme',
      recruiterEmail: 'hr@acme.vn',
      recruiterName: 'HR',
      candidateEmail: 'an@example.com',
      candidateName: 'An',
    });

    expect(add).toHaveBeenCalledTimes(2);
    expect(add.mock.calls[0]?.[2]?.jobId).toBe('email-noti01-app-1');
    expect(add.mock.calls[1]?.[2]?.jobId).toBe('email-noti02-app-1');

    // Queue failure must not reject the caller
    add.mockRejectedValue(new Error('Redis down'));
    await expect(
      service.enqueueApplicationSubmitted({
        applicationId: 'app-2',
        jobTitle: 'Backend',
        companyName: 'Acme',
        recruiterEmail: 'hr@acme.vn',
        recruiterName: 'HR',
        candidateEmail: 'an@example.com',
        candidateName: 'An',
      }),
    ).resolves.toBeUndefined();
  });

  it('EmailProcessor renders template and delegates to MailSender', async () => {
    const send = vi.fn<MailSender['send']>().mockResolvedValue(undefined);
    const processor = new EmailProcessor({ send });

    await processor.process({
      data: {
        type: 'APPLICATION_SUBMITTED_CANDIDATE',
        to: 'an@example.com',
        candidateName: 'An',
        jobTitle: 'Backend',
        companyName: 'Acme',
        applicationId: 'app-1',
      },
    } as Job<EmailJobData>);

    expect(send).toHaveBeenCalledWith(
      expect.objectContaining({
        to: 'an@example.com',
        subject: 'Đã nhận đơn ứng tuyển: Backend',
      }),
    );
  });

  it('renders and enqueues NOTI-03 for SHORTLISTED, HIRED, and REJECTED', async () => {
    for (const status of ['SHORTLISTED', 'HIRED', 'REJECTED'] as const) {
      const mail = renderEmailTemplate({
        type: 'APPLICATION_STATUS_CHANGED',
        to: 'an@example.com',
        candidateName: 'An <Dev>',
        jobTitle: 'Backend "Senior"',
        companyName: 'Acme & Co',
        applicationId: 'app-1',
        newStatus: status,
      });
      expect(mail.subject).toContain('Backend "Senior"');
      expect(mail.html).toContain('An &lt;Dev&gt;');
      expect(mail.html).toContain('Acme &amp; Co');
      expect(mail.html).toContain('app-1');
    }

    const add = vi.fn().mockResolvedValue(undefined);
    const service = new NotificationsService({
      add,
    } as unknown as Queue<EmailJobData>);

    await service.enqueueApplicationStatusChanged({
      applicationId: 'app-1',
      jobTitle: 'Backend',
      companyName: 'Acme',
      candidateEmail: 'an@example.com',
      candidateName: 'An',
      newStatus: 'SHORTLISTED',
    });

    expect(add).toHaveBeenCalledWith(
      'noti-03',
      expect.objectContaining({
        type: 'APPLICATION_STATUS_CHANGED',
        newStatus: 'SHORTLISTED',
      }),
      { jobId: 'email-noti03-app-1-shortlisted' },
    );
  });
});
