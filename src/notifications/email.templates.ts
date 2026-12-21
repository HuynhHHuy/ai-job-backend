export type ApplicationNotificationStatus =
  | 'SHORTLISTED'
  | 'HIRED'
  | 'REJECTED';

export type EmailJobData =
  | {
      type: 'APPLICATION_SUBMITTED_RECRUITER';
      to: string;
      recruiterName: string;
      candidateName: string;
      jobTitle: string;
      companyName: string;
      applicationId: string;
    }
  | {
      type: 'APPLICATION_SUBMITTED_CANDIDATE';
      to: string;
      candidateName: string;
      jobTitle: string;
      companyName: string;
      applicationId: string;
    }
  | {
      type: 'APPLICATION_STATUS_CHANGED';
      to: string;
      candidateName: string;
      jobTitle: string;
      companyName: string;
      applicationId: string;
      newStatus: ApplicationNotificationStatus;
    };

export interface RenderedEmail {
  subject: string;
  text: string;
  html: string;
}

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

/** Renders Vietnamese notification templates for NOTI-01, NOTI-02, and NOTI-03. */
export function renderEmailTemplate(data: EmailJobData): RenderedEmail {
  if (data.type === 'APPLICATION_SUBMITTED_RECRUITER') {
    const subject = `Có đơn ứng tuyển mới: ${data.jobTitle}`;
    const text = [
      `Xin chào ${data.recruiterName},`,
      '',
      `Ứng viên ${data.candidateName} vừa nộp đơn vào vị trí "${data.jobTitle}" tại ${data.companyName}.`,
      `Mã đơn: ${data.applicationId}`,
      '',
      'Vui lòng đăng nhập hệ thống để xem chi tiết hồ sơ.',
    ].join('\n');
    const html = [
      `<p>Xin chào ${escapeHtml(data.recruiterName)},</p>`,
      `<p>Ứng viên <strong>${escapeHtml(data.candidateName)}</strong> vừa nộp đơn vào vị trí <strong>${escapeHtml(data.jobTitle)}</strong> tại ${escapeHtml(data.companyName)}.</p>`,
      `<p>Mã đơn: <code>${escapeHtml(data.applicationId)}</code></p>`,
      '<p>Vui lòng đăng nhập hệ thống để xem chi tiết hồ sơ.</p>',
    ].join('');
    return { subject, text, html };
  }

  if (data.type === 'APPLICATION_STATUS_CHANGED') {
    const statusCopy: Record<
      ApplicationNotificationStatus,
      { subjectPrefix: string; bodyLine: string }
    > = {
      SHORTLISTED: {
        subjectPrefix: 'Hồ sơ của bạn đã vào vòng tiếp theo',
        bodyLine: `Chúc mừng! Đơn ứng tuyển của bạn cho vị trí "${data.jobTitle}" tại ${data.companyName} đã được đưa vào danh sách rút gọn.`,
      },
      HIRED: {
        subjectPrefix: 'Chúc mừng bạn đã được tuyển dụng',
        bodyLine: `Chúc mừng! Bạn đã được chọn cho vị trí "${data.jobTitle}" tại ${data.companyName}. Nhà tuyển dụng sẽ sớm liên hệ với bạn.`,
      },
      REJECTED: {
        subjectPrefix: 'Cập nhật kết quả ứng tuyển',
        bodyLine: `Cảm ơn bạn đã ứng tuyển vị trí "${data.jobTitle}" tại ${data.companyName}. Rất tiếc hồ sơ chưa phù hợp ở đợt tuyển dụng này.`,
      },
    };
    const copy = statusCopy[data.newStatus];
    const subject = `${copy.subjectPrefix}: ${data.jobTitle}`;
    const text = [
      `Xin chào ${data.candidateName},`,
      '',
      copy.bodyLine,
      `Mã đơn: ${data.applicationId}`,
      '',
      'Bạn có thể xem chi tiết trong mục "Đơn của tôi".',
    ].join('\n');
    const html = [
      `<p>Xin chào ${escapeHtml(data.candidateName)},</p>`,
      `<p>${escapeHtml(copy.bodyLine)}</p>`,
      `<p>Mã đơn: <code>${escapeHtml(data.applicationId)}</code></p>`,
      '<p>Bạn có thể xem chi tiết trong mục "Đơn của tôi".</p>',
    ].join('');
    return { subject, text, html };
  }

  const subject = `Đã nhận đơn ứng tuyển: ${data.jobTitle}`;
  const text = [
    `Xin chào ${data.candidateName},`,
    '',
    `Chúng tôi đã nhận được đơn ứng tuyển của bạn cho vị trí "${data.jobTitle}" tại ${data.companyName}.`,
    `Mã đơn: ${data.applicationId}`,
    '',
    'Bạn có thể theo dõi trạng thái đơn trong mục "Đơn của tôi".',
  ].join('\n');
  const html = [
    `<p>Xin chào ${escapeHtml(data.candidateName)},</p>`,
    `<p>Chúng tôi đã nhận được đơn ứng tuyển của bạn cho vị trí <strong>${escapeHtml(data.jobTitle)}</strong> tại ${escapeHtml(data.companyName)}.</p>`,
    `<p>Mã đơn: <code>${escapeHtml(data.applicationId)}</code></p>`,
    '<p>Bạn có thể theo dõi trạng thái đơn trong mục "Đơn của tôi".</p>',
  ].join('');
  return { subject, text, html };
}
