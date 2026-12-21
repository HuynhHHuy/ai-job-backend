import type { Queue } from 'bullmq';
import { describe, expect, it, vi } from 'vitest';
import { AppError } from '../common/errors/app-error.js';
import type { NotificationsService } from '../notifications/notifications.service.js';
import type { ApplicationScoreJobData } from './application-score.processor.js';
import {
  toCandidateApplicationResponse,
  type CandidateApplicationRow,
} from './application.schemas.js';
import type {
  ApplicationsRepository,
  ApplyJobRow,
} from './applications.repository.js';
import { ApplicationsService } from './applications.service.js';

const JOB_ID = '01955555-5555-7555-8555-555555555501';
const CV_ID = '01955555-5555-7555-8555-555555555502';
const CANDIDATE_ID = '01955555-5555-7555-8555-555555555503';
const APP_ID = '01955555-5555-7555-8555-555555555504';

const OPEN_JOB: ApplyJobRow = {
  id: JOB_ID,
  status: 'OPEN',
  deadline: new Date('2099-12-31T00:00:00.000Z'),
  title: 'Backend Engineer',
  companyName: 'Acme VN',
  recruiterEmail: 'hr@acme.vn',
  recruiterName: 'HR Acme',
};

function makeAppRow(
  overrides: Partial<CandidateApplicationRow> = {},
): CandidateApplicationRow {
  return {
    id: APP_ID,
    coverLetter: 'Rất mong được phỏng vấn',
    status: 'SUBMITTED',
    matchScore: null,
    matchResult: null,
    aiStatus: 'PENDING',
    createdAt: new Date('2026-12-18T05:00:00.000Z'),
    updatedAt: new Date('2026-12-18T05:00:00.000Z'),
    job: { id: JOB_ID, title: 'Backend Engineer', company: { name: 'Acme VN' } },
    cv: { id: CV_ID, fileName: 'cv.pdf' },
    ...overrides,
  };
}

function makeService() {
  const repo = {
    findJobForApply: vi.fn<ApplicationsRepository['findJobForApply']>(),
    createWithHistory: vi.fn<ApplicationsRepository['createWithHistory']>(),
    findByCandidate: vi.fn<ApplicationsRepository['findByCandidate']>(),
    withdrawForCandidate: vi.fn<ApplicationsRepository['withdrawForCandidate']>(),
  };
  const notifications = {
    enqueueApplicationSubmitted: vi
      .fn<NotificationsService['enqueueApplicationSubmitted']>()
      .mockResolvedValue(undefined),
  };
  const scoreQueue = {
    add: vi.fn().mockResolvedValue(undefined),
  };
  return {
    service: new ApplicationsService(
      repo as unknown as ApplicationsRepository,
      notifications as unknown as NotificationsService,
      scoreQueue as unknown as Queue<ApplicationScoreJobData>,
    ),
    repo,
    notifications,
    scoreQueue,
  };
}

describe('ApplicationsService', () => {
  it('submits application and normalizes blank coverLetter to null', async () => {
    const { service, repo, notifications } = makeService();
    repo.findJobForApply.mockResolvedValue(OPEN_JOB);
    repo.createWithHistory.mockResolvedValue({
      ok: true,
      application: makeAppRow({ coverLetter: null }),
      candidateEmail: 'candidate@example.com',
      candidateName: 'Nguyễn Văn A',
    });

    const result = await service.submitApplication(CANDIDATE_ID, JOB_ID, {
      cvId: CV_ID,
      coverLetter: '',
    });

    expect(repo.createWithHistory).toHaveBeenCalledWith({
      jobId: JOB_ID,
      candidateId: CANDIDATE_ID,
      cvId: CV_ID,
      coverLetter: null,
    });
    expect(notifications.enqueueApplicationSubmitted).toHaveBeenCalledWith({
      applicationId: APP_ID,
      jobTitle: 'Backend Engineer',
      companyName: 'Acme VN',
      recruiterEmail: 'hr@acme.vn',
      recruiterName: 'HR Acme',
      candidateEmail: 'candidate@example.com',
      candidateName: 'Nguyễn Văn A',
    });
    expect(result.status).toBe('SUBMITTED');
    expect(result.fit).toBeNull();
    expect('matchScore' in result).toBe(false);
    expect('aiStatus' in result).toBe(false);
  });

  it('throws 404 JOB_NOT_FOUND when job is missing/draft/hidden', async () => {
    const { service, repo } = makeService();
    repo.findJobForApply.mockResolvedValue(null);

    await expect(
      service.submitApplication(CANDIDATE_ID, JOB_ID, { cvId: CV_ID }),
    ).rejects.toMatchObject<Partial<AppError>>({
      status: 404,
      code: 'JOB_NOT_FOUND',
    });
  });

  it('throws 422 JOB_NOT_OPEN when job is CLOSED or past deadline', async () => {
    const { service, repo } = makeService();
    repo.findJobForApply.mockResolvedValue({ ...OPEN_JOB, status: 'CLOSED' });

    await expect(
      service.submitApplication(CANDIDATE_ID, JOB_ID, { cvId: CV_ID }),
    ).rejects.toMatchObject<Partial<AppError>>({
      status: 422,
      code: 'JOB_NOT_OPEN',
    });

    repo.findJobForApply.mockResolvedValue({
      ...OPEN_JOB,
      deadline: new Date('2020-01-01T00:00:00.000Z'),
    });

    await expect(
      service.submitApplication(CANDIDATE_ID, JOB_ID, { cvId: CV_ID }),
    ).rejects.toMatchObject<Partial<AppError>>({
      status: 422,
      code: 'JOB_NOT_OPEN',
    });
  });

  it('throws 404 CV_NOT_FOUND when CV does not belong to candidate or is hidden', async () => {
    const { service, repo } = makeService();
    repo.findJobForApply.mockResolvedValue(OPEN_JOB);
    repo.createWithHistory.mockResolvedValue({
      ok: false,
      reason: 'CV_NOT_FOUND',
    });

    await expect(
      service.submitApplication(CANDIDATE_ID, JOB_ID, { cvId: CV_ID }),
    ).rejects.toMatchObject<Partial<AppError>>({
      status: 404,
      code: 'CV_NOT_FOUND',
    });
  });

  it('throws 409 ALREADY_APPLIED on duplicate submission', async () => {
    const { service, repo } = makeService();
    repo.findJobForApply.mockResolvedValue(OPEN_JOB);
    repo.createWithHistory.mockResolvedValue({
      ok: false,
      reason: 'ALREADY_APPLIED',
    });

    await expect(
      service.submitApplication(CANDIDATE_ID, JOB_ID, { cvId: CV_ID }),
    ).rejects.toMatchObject<Partial<AppError>>({
      status: 409,
      code: 'ALREADY_APPLIED',
    });
  });

  it('lists candidate applications with pagination metadata', async () => {
    const { service, repo } = makeService();
    repo.findByCandidate.mockResolvedValue({
      rows: [makeAppRow()],
      total: 1,
    });

    const res = await service.listMyApplications(CANDIDATE_ID, {
      status: 'SUBMITTED',
    });

    expect(repo.findByCandidate).toHaveBeenCalledWith({
      candidateId: CANDIDATE_ID,
      status: 'SUBMITTED',
      page: 1,
      pageSize: 20,
    });
    expect(res.data).toHaveLength(1);
    expect(res.meta).toEqual({ page: 1, pageSize: 20, total: 1 });
  });

  it('withdraws application and propagates 404 / 422 with currentStatus', async () => {
    const { service, repo } = makeService();
    repo.withdrawForCandidate.mockResolvedValueOnce({
      ok: true,
      application: makeAppRow({ status: 'WITHDRAWN' }),
    });

    const withdrawn = await service.withdrawApplication(CANDIDATE_ID, APP_ID);
    expect(withdrawn.status).toBe('WITHDRAWN');

    repo.withdrawForCandidate.mockResolvedValueOnce({
      ok: false,
      reason: 'NOT_FOUND',
    });
    await expect(
      service.withdrawApplication(CANDIDATE_ID, APP_ID),
    ).rejects.toMatchObject<Partial<AppError>>({
      status: 404,
      code: 'APPLICATION_NOT_FOUND',
    });

    repo.withdrawForCandidate.mockResolvedValueOnce({
      ok: false,
      reason: 'INVALID_STATUS',
      currentStatus: 'SHORTLISTED',
    });
    await expect(
      service.withdrawApplication(CANDIDATE_ID, APP_ID),
    ).rejects.toMatchObject<Partial<AppError>>({
      status: 422,
      code: 'INVALID_STATUS_TRANSITION',
      meta: { currentStatus: 'SHORTLISTED' },
    });
  });

  it('computes fit only when REJECTED + DONE, never leaking raw score', () => {
    const submittedScored = toCandidateApplicationResponse(
      makeAppRow({ status: 'SUBMITTED', aiStatus: 'DONE', matchScore: 88 }),
    );
    expect(submittedScored.fit).toBeNull();

    const rejectedScored = toCandidateApplicationResponse(
      makeAppRow({
        status: 'REJECTED',
        aiStatus: 'DONE',
        matchScore: 62,
        matchResult: {
          missingRequiredSkills: ['kubernetes'],
          missingNiceToHaveSkills: ['terraform'],
          summary: 'internal recruiter summary',
        },
      }),
    );
    expect(rejectedScored.fit).toEqual({
      level: 'MEDIUM',
      missingRequiredSkills: ['kubernetes'],
      missingNiceToHaveSkills: ['terraform'],
    });
    expect('summary' in rejectedScored).toBe(false);
    expect('matchScore' in rejectedScored).toBe(false);
  });
});
