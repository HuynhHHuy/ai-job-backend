import type { Queue } from 'bullmq';
import type { Redis } from 'ioredis';
import { describe, expect, it, vi } from 'vitest';
import { AppError } from '../common/errors/app-error.js';
import type { CompaniesRepository } from '../companies/companies.repository.js';
import type { NotificationsService } from '../notifications/notifications.service.js';
import type { ApplicationScoreJobData } from './application-score.processor.js';
import {
  jobApplicationsQuerySchema,
  toCandidateApplicationResponse,
  toRecruiterApplicationItem,
  type CandidateApplicationRow,
  type RecruiterApplicationItemRow,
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
const RECRUITER_ID = '01955555-5555-7555-8555-555555555505';
const COMPANY_ID = '01955555-5555-7555-8555-555555555506';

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
    findAiStatusForCompany:
      vi.fn<ApplicationsRepository['findAiStatusForCompany']>(),
    resetSingleForRescore:
      vi.fn<ApplicationsRepository['resetSingleForRescore']>(),
    ownsJob: vi.fn<ApplicationsRepository['ownsJob']>(),
    resetJobApplicationsForRescore:
      vi.fn<ApplicationsRepository['resetJobApplicationsForRescore']>(),
    findByJobForRecruiter:
      vi.fn<ApplicationsRepository['findByJobForRecruiter']>(),
  };
  const companies = {
    findByOwnerId: vi.fn<CompaniesRepository['findByOwnerId']>(),
  };
  const notifications = {
    enqueueApplicationSubmitted: vi
      .fn<NotificationsService['enqueueApplicationSubmitted']>()
      .mockResolvedValue(undefined),
  };
  const scoreQueue = {
    add: vi.fn().mockResolvedValue(undefined),
    addBulk: vi.fn().mockResolvedValue(undefined),
  };
  const redis = {
    incr: vi.fn().mockResolvedValue(1),
    expire: vi.fn().mockResolvedValue(1),
    decr: vi.fn().mockResolvedValue(0),
  };
  return {
    service: new ApplicationsService(
      repo as unknown as ApplicationsRepository,
      companies as unknown as CompaniesRepository,
      notifications as unknown as NotificationsService,
      scoreQueue as unknown as Queue<ApplicationScoreJobData>,
      redis as unknown as Redis,
    ),
    repo,
    companies,
    notifications,
    scoreQueue,
    redis,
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

  describe('rescoreApplication (S5-03)', () => {
    it('throws 404 when recruiter has no company or does not own the application', async () => {
      const { service, companies, repo } = makeService();
      companies.findByOwnerId.mockResolvedValueOnce(null);

      await expect(
        service.rescoreApplication(RECRUITER_ID, APP_ID),
      ).rejects.toMatchObject<Partial<AppError>>({
        status: 404,
        code: 'APPLICATION_NOT_FOUND',
      });

      companies.findByOwnerId.mockResolvedValueOnce({ id: COMPANY_ID } as never);
      repo.findAiStatusForCompany.mockResolvedValueOnce(null);

      await expect(
        service.rescoreApplication(RECRUITER_ID, APP_ID),
      ).rejects.toMatchObject<Partial<AppError>>({
        status: 404,
        code: 'APPLICATION_NOT_FOUND',
      });
    });

    it('throws 422 AI_TASK_IN_PROGRESS without incrementing rate limit when PENDING/PROCESSING', async () => {
      const { service, companies, repo, redis } = makeService();
      companies.findByOwnerId.mockResolvedValue({ id: COMPANY_ID } as never);
      repo.findAiStatusForCompany.mockResolvedValue({
        id: APP_ID,
        aiStatus: 'PROCESSING',
      });

      await expect(
        service.rescoreApplication(RECRUITER_ID, APP_ID),
      ).rejects.toMatchObject<Partial<AppError>>({
        status: 422,
        code: 'AI_TASK_IN_PROGRESS',
      });
      expect(redis.incr).not.toHaveBeenCalled();
    });

    it('resets DONE/FAILED application to PENDING and enqueues force score job', async () => {
      const { service, companies, repo, scoreQueue, redis } = makeService();
      companies.findByOwnerId.mockResolvedValue({ id: COMPANY_ID } as never);
      repo.findAiStatusForCompany.mockResolvedValue({
        id: APP_ID,
        aiStatus: 'DONE',
      });
      repo.resetSingleForRescore.mockResolvedValue(true);

      const res = await service.rescoreApplication(RECRUITER_ID, APP_ID);

      expect(res).toEqual({ id: APP_ID, aiStatus: 'PENDING' });
      expect(redis.expire).toHaveBeenCalledTimes(1);
      expect(scoreQueue.add).toHaveBeenCalledWith(
        'score-application',
        { applicationId: APP_ID, force: true },
        expect.objectContaining({ jobId: expect.stringContaining(`score-${APP_ID}-re-`) }),
      );
    });

    it('throws 429 RESCORE_LIMIT_REACHED and refunds counter above 3/day', async () => {
      const { service, companies, repo, redis } = makeService();
      companies.findByOwnerId.mockResolvedValue({ id: COMPANY_ID } as never);
      repo.findAiStatusForCompany.mockResolvedValue({
        id: APP_ID,
        aiStatus: 'FAILED',
      });
      redis.incr.mockResolvedValue(4);

      await expect(
        service.rescoreApplication(RECRUITER_ID, APP_ID),
      ).rejects.toMatchObject<Partial<AppError>>({
        status: 429,
        code: 'RESCORE_LIMIT_REACHED',
      });
      expect(redis.decr).toHaveBeenCalledTimes(1);
      expect(repo.resetSingleForRescore).not.toHaveBeenCalled();
    });

    it('refunds counter and throws 422 if concurrent request claimed rescore first', async () => {
      const { service, companies, repo, redis } = makeService();
      companies.findByOwnerId.mockResolvedValue({ id: COMPANY_ID } as never);
      repo.findAiStatusForCompany.mockResolvedValue({
        id: APP_ID,
        aiStatus: 'DONE',
      });
      repo.resetSingleForRescore.mockResolvedValue(false);

      await expect(
        service.rescoreApplication(RECRUITER_ID, APP_ID),
      ).rejects.toMatchObject<Partial<AppError>>({
        status: 422,
        code: 'AI_TASK_IN_PROGRESS',
      });
      expect(redis.decr).toHaveBeenCalledTimes(1);
    });
    it('allows the 3rd rescore of the day and refunds quota on DB error', async () => {
      const { service, companies, repo, redis } = makeService();
      companies.findByOwnerId.mockResolvedValue({ id: COMPANY_ID } as never);
      repo.findAiStatusForCompany.mockResolvedValue({
        id: APP_ID,
        aiStatus: 'DONE',
      });
      redis.incr.mockResolvedValueOnce(3);
      repo.resetSingleForRescore.mockResolvedValueOnce(true);

      await expect(
        service.rescoreApplication(RECRUITER_ID, APP_ID),
      ).resolves.toEqual({ id: APP_ID, aiStatus: 'PENDING' });

      redis.incr.mockResolvedValueOnce(1);
      repo.resetSingleForRescore.mockRejectedValueOnce(new Error('DB blip'));
      await expect(
        service.rescoreApplication(RECRUITER_ID, APP_ID),
      ).rejects.toThrow('DB blip');
      expect(redis.decr).toHaveBeenCalledTimes(1);
    });
  });

  describe('rescoreJobApplications (S5-03)', () => {
    it('throws 404 JOB_NOT_FOUND when recruiter does not own job', async () => {
      const { service, companies, repo } = makeService();
      companies.findByOwnerId.mockResolvedValue({ id: COMPANY_ID } as never);
      repo.ownsJob.mockResolvedValue(false);

      await expect(
        service.rescoreJobApplications(RECRUITER_ID, JOB_ID),
      ).rejects.toMatchObject<Partial<AppError>>({
        status: 404,
        code: 'JOB_NOT_FOUND',
      });
    });

    it('bulk-enqueues eligible applications at low priority and returns queuedCount', async () => {
      const { service, companies, repo, scoreQueue } = makeService();
      companies.findByOwnerId.mockResolvedValue({ id: COMPANY_ID } as never);
      repo.ownsJob.mockResolvedValue(true);
      repo.resetJobApplicationsForRescore.mockResolvedValue([
        APP_ID,
        '01955555-5555-7555-8555-555555555599',
      ]);

      const res = await service.rescoreJobApplications(RECRUITER_ID, JOB_ID);

      expect(res).toEqual({ queuedCount: 2 });
      expect(scoreQueue.addBulk).toHaveBeenCalledTimes(1);
      expect(scoreQueue.addBulk).toHaveBeenCalledWith([
        expect.objectContaining({
          name: 'score-application',
          data: { applicationId: APP_ID, force: true },
          opts: expect.objectContaining({ priority: 10 }),
        }),
        expect.objectContaining({
          name: 'score-application',
          data: {
            applicationId: '01955555-5555-7555-8555-555555555599',
            force: true,
          },
          opts: expect.objectContaining({ priority: 10 }),
        }),
      ]);
    });

    it('refunds daily quota when 0 applications are eligible or DB fails', async () => {
      const { service, companies, repo, redis, scoreQueue } = makeService();
      companies.findByOwnerId.mockResolvedValue({ id: COMPANY_ID } as never);
      repo.ownsJob.mockResolvedValue(true);
      repo.resetJobApplicationsForRescore.mockResolvedValueOnce([]);

      const res = await service.rescoreJobApplications(RECRUITER_ID, JOB_ID);

      expect(res).toEqual({ queuedCount: 0 });
      expect(redis.decr).toHaveBeenCalledTimes(1);
      expect(scoreQueue.addBulk).not.toHaveBeenCalled();

      repo.resetJobApplicationsForRescore.mockRejectedValueOnce(
        new Error('DB timeout'),
      );
      await expect(
        service.rescoreJobApplications(RECRUITER_ID, JOB_ID),
      ).rejects.toThrow('DB timeout');
      expect(redis.decr).toHaveBeenCalledTimes(2);
    });

    it('throws 429 RESCORE_ALL_LIMIT_REACHED above 1/day per job', async () => {
      const { service, companies, repo, redis } = makeService();
      companies.findByOwnerId.mockResolvedValue({ id: COMPANY_ID } as never);
      repo.ownsJob.mockResolvedValue(true);
      redis.incr.mockResolvedValue(2);

      await expect(
        service.rescoreJobApplications(RECRUITER_ID, JOB_ID),
      ).rejects.toMatchObject<Partial<AppError>>({
        status: 429,
        code: 'RESCORE_ALL_LIMIT_REACHED',
      });
      expect(redis.decr).toHaveBeenCalledTimes(1);
    });
  });

  describe('listJobApplications (S5-04)', () => {
    function makeRecruiterRow(
      overrides: Partial<RecruiterApplicationItemRow> = {},
    ): RecruiterApplicationItemRow {
      return {
        id: APP_ID,
        status: 'SUBMITTED',
        aiStatus: 'DONE',
        aiError: null,
        aiErrorCode: null,
        matchScore: 84,
        matchResult: { summary: 'Phù hợp tốt với yêu cầu NestJS' },
        createdAt: new Date('2026-12-18T05:00:00.000Z'),
        candidate: { id: CANDIDATE_ID, fullName: 'Nguyễn Văn A' },
        ...overrides,
      };
    }

    it('throws 404 JOB_NOT_FOUND when recruiter does not own the job', async () => {
      const { service, companies, repo } = makeService();
      companies.findByOwnerId.mockResolvedValue({ id: COMPANY_ID } as never);
      repo.ownsJob.mockResolvedValue(false);

      await expect(
        service.listJobApplications(RECRUITER_ID, JOB_ID, {}),
      ).rejects.toMatchObject<Partial<AppError>>({
        status: 404,
        code: 'JOB_NOT_FOUND',
      });
    });

    it('forwards filters, defaults pagination, and maps recruiter item fields', async () => {
      const { service, companies, repo } = makeService();
      companies.findByOwnerId.mockResolvedValue({ id: COMPANY_ID } as never);
      repo.ownsJob.mockResolvedValue(true);
      repo.findByJobForRecruiter.mockResolvedValue({
        rows: [
          makeRecruiterRow(),
          makeRecruiterRow({
            id: '01955555-5555-7555-8555-555555555599',
            aiStatus: 'FAILED',
            aiErrorCode: 'AI_CV_NOT_PARSED',
            aiError: 'CV chưa trích xuất được',
            matchScore: null,
            matchResult: null,
          }),
        ],
        total: 2,
      });

      const res = await service.listJobApplications(RECRUITER_ID, JOB_ID, {
        status: 'SUBMITTED',
        minScore: 50,
        maxScore: 95,
      });

      expect(repo.findByJobForRecruiter).toHaveBeenCalledWith({
        jobId: JOB_ID,
        status: 'SUBMITTED',
        minScore: 50,
        maxScore: 95,
        page: 1,
        pageSize: 20,
      });
      expect(res.meta).toEqual({ page: 1, pageSize: 20, total: 2 });
      expect(res.data[0]).toEqual({
        id: APP_ID,
        candidate: { id: CANDIDATE_ID, fullName: 'Nguyễn Văn A' },
        status: 'SUBMITTED',
        aiStatus: 'DONE',
        aiError: null,
        matchScore: 84,
        summary: 'Phù hợp tốt với yêu cầu NestJS',
        createdAt: '2026-12-18T05:00:00.000Z',
      });
      expect(res.data[1]?.aiError).toEqual({
        code: 'AI_CV_NOT_PARSED',
        message: 'CV chưa trích xuất được',
      });
      expect(res.data[1]?.summary).toBeNull();
    });

    it('validates jobApplicationsQuerySchema (minScore <= maxScore and blank strings)', () => {
      expect(
        jobApplicationsQuerySchema.safeParse({
          status: '',
          minScore: ' ',
          maxScore: '  ',
          page: '',
          pageSize: '',
        }),
      ).toEqual({
        success: true,
        data: {
          status: undefined,
          minScore: undefined,
          maxScore: undefined,
          page: undefined,
          pageSize: undefined,
        },
      });

      expect(
        jobApplicationsQuerySchema.safeParse({ minScore: 80, maxScore: 60 })
          .success,
      ).toBe(false);

      const ok = jobApplicationsQuerySchema.safeParse({
        minScore: '50',
        maxScore: '50',
        page: '2',
        pageSize: '50',
      });
      expect(ok.success).toBe(true);

      const item = toRecruiterApplicationItem(
        makeRecruiterRow({
          aiStatus: 'DONE',
          aiErrorCode: 'AI_FAILED',
          aiError: 'stale error',
        }),
      );
      expect(item.aiError).toBeNull();

      const nonDoneWithStale = toRecruiterApplicationItem(
        makeRecruiterRow({
          aiStatus: 'PENDING',
          matchScore: 88,
          matchResult: { summary: 'stale summary' },
        }),
      );
      expect(nonDoneWithStale.matchScore).toBeNull();
      expect(nonDoneWithStale.summary).toBeNull();
    });
  });
});
