import type { Queue } from 'bullmq';
import type { Redis } from 'ioredis';
import { describe, expect, it, vi } from 'vitest';
import { computeJobContentHash } from '../ai/prompts/application-match.prompt.js';
import { AppError } from '../common/errors/app-error.js';
import type { CompaniesRepository } from '../companies/companies.repository.js';
import type { NotificationsService } from '../notifications/notifications.service.js';
import type { StorageService } from '../storage/storage.service.js';
import type { ApplicationScoreJobData } from './application-score.processor.js';
import {
  ALLOWED_RECRUITER_TRANSITIONS,
  bulkRejectBodySchema,
  changeApplicationStatusBodySchema,
  jobApplicationsQuerySchema,
  toCandidateApplicationResponse,
  toRecruiterApplicationItem,
  type CandidateApplicationRow,
  type RecruiterApplicationDetailRow,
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
    findDetailForCompany:
      vi.fn<ApplicationsRepository['findDetailForCompany']>(),
    openForCompany: vi.fn<ApplicationsRepository['openForCompany']>(),
    changeStatusForCompany:
      vi.fn<ApplicationsRepository['changeStatusForCompany']>(),
    rejectSingleInJob: vi.fn<ApplicationsRepository['rejectSingleInJob']>(),
  };
  const companies = {
    findByOwnerId: vi.fn<CompaniesRepository['findByOwnerId']>(),
  };
  const notifications = {
    enqueueApplicationSubmitted: vi
      .fn<NotificationsService['enqueueApplicationSubmitted']>()
      .mockResolvedValue(undefined),
    enqueueApplicationStatusChanged: vi
      .fn<NotificationsService['enqueueApplicationStatusChanged']>()
      .mockResolvedValue(undefined),
  };
  const storage = {
    getDownloadUrl: vi
      .fn<StorageService['getDownloadUrl']>()
      .mockResolvedValue('https://files.example.com/cv.pdf?sig=1'),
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
      storage as unknown as StorageService,
      scoreQueue as unknown as Queue<ApplicationScoreJobData>,
      redis as unknown as Redis,
    ),
    repo,
    companies,
    notifications,
    storage,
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

  it('computes fit only when REJECTED + DONE at exact boundaries, never leaking internal AI fields (S5-07)', () => {
    const nonRejectedStatuses = [
      'SUBMITTED',
      'REVIEWING',
      'SHORTLISTED',
      'HIRED',
      'WITHDRAWN',
    ] as const;
    for (const status of nonRejectedStatuses) {
      const res = toCandidateApplicationResponse(
        makeAppRow({ status, aiStatus: 'DONE', matchScore: 88 }),
      );
      expect(res.fit).toBeNull();
    }

    expect(
      toCandidateApplicationResponse(
        makeAppRow({ status: 'REJECTED', aiStatus: 'PENDING', matchScore: 80 }),
      ).fit,
    ).toBeNull();
    expect(
      toCandidateApplicationResponse(
        makeAppRow({ status: 'REJECTED', aiStatus: 'FAILED', matchScore: 80 }),
      ).fit,
    ).toBeNull();
    expect(
      toCandidateApplicationResponse(
        makeAppRow({ status: 'REJECTED', aiStatus: 'DONE', matchScore: null }),
      ).fit,
    ).toBeNull();

    const boundaries: Array<[number, 'HIGH' | 'MEDIUM' | 'LOW']> = [
      [100, 'HIGH'],
      [75, 'HIGH'],
      [74, 'MEDIUM'],
      [50, 'MEDIUM'],
      [49, 'LOW'],
      [0, 'LOW'],
    ];
    for (const [score, expectedLevel] of boundaries) {
      const res = toCandidateApplicationResponse(
        makeAppRow({
          status: 'REJECTED',
          aiStatus: 'DONE',
          matchScore: score,
          matchResult: {
            missingRequiredSkills: ['kubernetes'],
            missingNiceToHaveSkills: ['terraform'],
            matchedSkills: ['typescript'],
            strengths: ['strong backend'],
            gaps: ['no k8s'],
            subScores: { skills: 60, experience: 65, education: 70, level: 60 },
            summary: 'internal recruiter summary',
          },
        }),
      );
      expect(res.fit).toEqual({
        level: expectedLevel,
        missingRequiredSkills: ['kubernetes'],
        missingNiceToHaveSkills: ['terraform'],
      });
      for (const forbidden of [
        'matchScore',
        'aiStatus',
        'aiError',
        'subScores',
        'strengths',
        'gaps',
        'matchedSkills',
        'summary',
      ]) {
        expect(forbidden in res).toBe(false);
        expect(res.fit && forbidden in res.fit).toBe(false);
      }
    }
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

  describe('S5-05 detail, open, and status transitions', () => {
    const jobSnapshot = {
      id: JOB_ID,
      title: 'Backend Engineer',
      level: 'SENIOR' as const,
      workMode: 'HYBRID' as const,
      requiredSkills: ['typescript', 'nestjs'],
      niceToHaveSkills: ['redis'],
      requirements: '3+ năm TypeScript',
      description: 'Xây dựng hệ thống backend',
    };

    function makeDetailRow(
      overrides: Partial<RecruiterApplicationDetailRow> = {},
    ): RecruiterApplicationDetailRow {
      return {
        id: APP_ID,
        status: 'REVIEWING',
        aiStatus: 'DONE',
        aiError: null,
        aiErrorCode: null,
        matchScore: 86,
        matchResult: {
          subScores: { skills: 90, experience: 85, education: 80, level: 88 },
          strengths: ['Mạnh TypeScript'],
          gaps: ['Thiếu kinh nghiệm Redis cluster'],
          matchedSkills: ['typescript', 'nestjs'],
          missingRequiredSkills: [],
          missingNiceToHaveSkills: ['redis'],
          summary: 'Ứng viên phù hợp cao',
          promptVersion: 'match-v1',
          jobContentHash: computeJobContentHash(jobSnapshot),
        },
        createdAt: new Date('2026-12-18T05:00:00.000Z'),
        candidate: { id: CANDIDATE_ID, fullName: 'Nguyễn Văn A' },
        coverLetter: 'Rất mong được đồng hành',
        job: jobSnapshot,
        cv: {
          id: CV_ID,
          fileName: 'cv.pdf',
          fileKey: 'cvs/1.pdf',
          aiStatus: 'DONE',
          parsed: {
            fullName: 'Nguyễn Văn A',
            email: 'a@example.com',
            phone: '0901234567',
            summary: 'Backend dev',
            skills: ['typescript'],
            experiences: [],
            education: [],
            certifications: [],
            languages: ['Vietnamese'],
            totalYearsExperience: 4,
          },
        },
        history: [
          {
            fromStatus: null,
            toStatus: 'SUBMITTED',
            changedAt: new Date('2026-12-18T05:00:00.000Z'),
            changedBy: {
              id: CANDIDATE_ID,
              fullName: 'Nguyễn Văn A',
              role: 'CANDIDATE',
            },
          },
          {
            fromStatus: 'SUBMITTED',
            toStatus: 'REVIEWING',
            changedAt: new Date('2026-12-18T06:00:00.000Z'),
            changedBy: {
              id: RECRUITER_ID,
              fullName: 'HR Acme',
              role: 'RECRUITER',
            },
          },
        ],
        ...overrides,
      };
    }

    it('returns full application detail with presigned CV URL, isStale detection, and allowedTransitions', async () => {
      const { service, companies, repo, storage } = makeService();
      companies.findByOwnerId.mockResolvedValue({ id: COMPANY_ID } as never);
      repo.findDetailForCompany.mockResolvedValueOnce(makeDetailRow());

      const detail = await service.getApplicationDetail(RECRUITER_ID, APP_ID);

      expect(storage.getDownloadUrl).toHaveBeenCalledWith({
        key: 'cvs/1.pdf',
        fileName: 'cv.pdf',
        expiresInSeconds: 900,
      });
      expect(detail.match?.isStale).toBe(false);
      expect(detail.match?.score).toBe(86);
      expect(detail.cv.downloadUrl).toBe('https://files.example.com/cv.pdf?sig=1');
      expect(detail.cv.parsed?.email).toBe('a@example.com');
      expect(detail.allowedTransitions).toEqual(['SHORTLISTED', 'REJECTED']);
      expect(detail.history).toHaveLength(2);

      // When job content changes after scoring, isStale becomes true
      repo.findDetailForCompany.mockResolvedValueOnce(
        makeDetailRow({
          job: { ...jobSnapshot, requiredSkills: ['typescript', 'nestjs', 'go'] },
        }),
      );
      const staleDetail = await service.getApplicationDetail(
        RECRUITER_ID,
        APP_ID,
      );
      expect(staleDetail.match?.isStale).toBe(true);
    });

    it('opens application idempotently without sending email', async () => {
      const { service, companies, repo, notifications } = makeService();
      companies.findByOwnerId.mockResolvedValue({ id: COMPANY_ID } as never);
      repo.openForCompany.mockResolvedValue({
        id: APP_ID,
        status: 'REVIEWING',
        aiStatus: 'DONE',
        aiError: null,
        aiErrorCode: null,
        matchScore: 80,
        matchResult: { summary: 'Tốt' },
        createdAt: new Date('2026-12-18T05:00:00.000Z'),
        candidate: { id: CANDIDATE_ID, fullName: 'Nguyễn Văn A' },
      });

      const res = await service.openApplication(RECRUITER_ID, APP_ID);
      expect(res.status).toBe('REVIEWING');
      expect(
        notifications.enqueueApplicationStatusChanged,
      ).not.toHaveBeenCalled();
    });

    it('changes status, enqueues NOTI-03 email, and propagates 422 INVALID_STATUS_TRANSITION', async () => {
      const { service, companies, repo, notifications } = makeService();
      companies.findByOwnerId.mockResolvedValue({ id: COMPANY_ID } as never);
      repo.changeStatusForCompany.mockResolvedValueOnce({
        ok: true,
        application: {
          id: APP_ID,
          status: 'SHORTLISTED',
          aiStatus: 'DONE',
          aiError: null,
          aiErrorCode: null,
          matchScore: 86,
          matchResult: { summary: 'Phù hợp' },
          createdAt: new Date('2026-12-18T05:00:00.000Z'),
          candidate: { id: CANDIDATE_ID, fullName: 'Nguyễn Văn A' },
        },
        candidateEmail: 'a@example.com',
        candidateName: 'Nguyễn Văn A',
        jobTitle: 'Backend Engineer',
        companyName: 'Acme VN',
      });

      const updated = await service.changeApplicationStatus(
        RECRUITER_ID,
        APP_ID,
        { status: 'SHORTLISTED' },
      );
      expect(updated.status).toBe('SHORTLISTED');
      expect(notifications.enqueueApplicationStatusChanged).toHaveBeenCalledWith(
        {
          applicationId: APP_ID,
          jobTitle: 'Backend Engineer',
          companyName: 'Acme VN',
          candidateEmail: 'a@example.com',
          candidateName: 'Nguyễn Văn A',
          newStatus: 'SHORTLISTED',
        },
      );

      repo.changeStatusForCompany.mockResolvedValueOnce({
        ok: false,
        reason: 'INVALID_STATUS',
        currentStatus: 'WITHDRAWN',
      });
      await expect(
        service.changeApplicationStatus(RECRUITER_ID, APP_ID, {
          status: 'HIRED',
        }),
      ).rejects.toMatchObject<Partial<AppError>>({
        status: 422,
        code: 'INVALID_STATUS_TRANSITION',
        meta: { currentStatus: 'WITHDRAWN' },
      });
    });

    it('enforces BR-05 matrix, validates body schema, returns null match/parsed when not DONE, and 404 when unowned', async () => {
      expect(ALLOWED_RECRUITER_TRANSITIONS).toEqual({
        SUBMITTED: ['REJECTED'],
        REVIEWING: ['SHORTLISTED', 'REJECTED'],
        SHORTLISTED: ['HIRED', 'REJECTED'],
        HIRED: [],
        REJECTED: [],
        WITHDRAWN: [],
      });

      expect(
        changeApplicationStatusBodySchema.safeParse({ status: 'SHORTLISTED' })
          .success,
      ).toBe(true);
      expect(
        changeApplicationStatusBodySchema.safeParse({ status: 'REVIEWING' })
          .success,
      ).toBe(false);
      expect(
        changeApplicationStatusBodySchema.safeParse({ status: 'WITHDRAWN' })
          .success,
      ).toBe(false);

      const { service, companies, repo } = makeService();
      companies.findByOwnerId.mockResolvedValueOnce({ id: COMPANY_ID } as never);
      repo.findDetailForCompany.mockResolvedValueOnce(
        makeDetailRow({
          aiStatus: 'PENDING',
          cv: {
            id: CV_ID,
            fileName: 'cv.pdf',
            fileKey: 'cvs/1.pdf',
            aiStatus: 'FAILED',
            parsed: { fullName: 'stale' },
          },
        }),
      );
      const pendingDetail = await service.getApplicationDetail(
        RECRUITER_ID,
        APP_ID,
      );
      expect(pendingDetail.match).toBeNull();
      expect(pendingDetail.cv.parsed).toBeNull();

      companies.findByOwnerId.mockResolvedValue(null);
      await expect(
        service.getApplicationDetail(RECRUITER_ID, APP_ID),
      ).rejects.toMatchObject<Partial<AppError>>({
        status: 404,
        code: 'APPLICATION_NOT_FOUND',
      });
      await expect(
        service.openApplication(RECRUITER_ID, APP_ID),
      ).rejects.toMatchObject<Partial<AppError>>({
        status: 404,
        code: 'APPLICATION_NOT_FOUND',
      });
      await expect(
        service.changeApplicationStatus(RECRUITER_ID, APP_ID, {
          status: 'REJECTED',
        }),
      ).rejects.toMatchObject<Partial<AppError>>({
        status: 404,
        code: 'APPLICATION_NOT_FOUND',
      });
    });
  });

  describe('bulkRejectApplications (S5-06)', () => {
    const APP_ID_2 = '01955555-5555-7555-8555-555555555511';
    const APP_ID_3 = '01955555-5555-7555-8555-555555555512';

    it('validates bulkRejectBodySchema (1..100 unique UUIDs)', () => {
      expect(bulkRejectBodySchema.safeParse({ applicationIds: [] }).success).toBe(
        false,
      );
      expect(
        bulkRejectBodySchema.safeParse({ applicationIds: [APP_ID, APP_ID] })
          .success,
      ).toBe(false);
      expect(
        bulkRejectBodySchema.safeParse({
          applicationIds: [APP_ID.toLowerCase(), APP_ID.toUpperCase()],
        }).success,
      ).toBe(false);
      expect(
        bulkRejectBodySchema.safeParse({
          applicationIds: Array.from(
            { length: 100 },
            (_, i) =>
              `01955555-5555-7555-8555-${String(i).padStart(12, '0')}`,
          ),
        }).success,
      ).toBe(true);
      expect(
        bulkRejectBodySchema.safeParse({
          applicationIds: Array.from(
            { length: 101 },
            (_, i) =>
              `01955555-5555-7555-8555-${String(i).padStart(12, '0')}`,
          ),
        }).success,
      ).toBe(false);
      expect(
        bulkRejectBodySchema.safeParse({ applicationIds: [APP_ID, APP_ID_2] })
          .success,
      ).toBe(true);
    });

    it('throws 404 JOB_NOT_FOUND when recruiter has no company or does not own the job', async () => {
      const { service, companies, repo } = makeService();
      companies.findByOwnerId.mockResolvedValueOnce(null);

      await expect(
        service.bulkRejectApplications(RECRUITER_ID, JOB_ID, {
          applicationIds: [APP_ID],
        }),
      ).rejects.toMatchObject<Partial<AppError>>({
        status: 404,
        code: 'JOB_NOT_FOUND',
      });
      expect(repo.ownsJob).not.toHaveBeenCalled();

      companies.findByOwnerId.mockResolvedValueOnce({ id: COMPANY_ID } as never);
      repo.ownsJob.mockResolvedValueOnce(false);

      await expect(
        service.bulkRejectApplications(RECRUITER_ID, JOB_ID, {
          applicationIds: [APP_ID],
        }),
      ).rejects.toMatchObject<Partial<AppError>>({
        status: 404,
        code: 'JOB_NOT_FOUND',
      });
    });

    it('rejects active applications, skips final/not-in-job, and sends NOTI-03 only for rejected', async () => {
      const { service, companies, repo, notifications } = makeService();
      companies.findByOwnerId.mockResolvedValue({ id: COMPANY_ID } as never);
      repo.ownsJob.mockResolvedValue(true);
      repo.rejectSingleInJob
        .mockResolvedValueOnce({
          ok: true,
          candidateEmail: 'a@example.com',
          candidateName: 'Nguyễn Văn A',
          jobTitle: 'Backend Engineer',
          companyName: 'Acme VN',
        })
        .mockResolvedValueOnce({
          ok: false,
          reason: 'FINAL_STATUS',
          status: 'HIRED',
        })
        .mockResolvedValueOnce({
          ok: false,
          reason: 'NOT_IN_JOB',
          status: null,
        });

      const res = await service.bulkRejectApplications(RECRUITER_ID, JOB_ID, {
        applicationIds: [APP_ID, APP_ID_2, APP_ID_3],
      });

      expect(res).toEqual({
        rejected: [APP_ID],
        skipped: [
          { id: APP_ID_2, reason: 'FINAL_STATUS', status: 'HIRED' },
          { id: APP_ID_3, reason: 'NOT_IN_JOB', status: null },
        ],
      });
      expect(
        notifications.enqueueApplicationStatusChanged,
      ).toHaveBeenCalledTimes(1);
      expect(
        notifications.enqueueApplicationStatusChanged,
      ).toHaveBeenCalledWith({
        applicationId: APP_ID,
        jobTitle: 'Backend Engineer',
        companyName: 'Acme VN',
        candidateEmail: 'a@example.com',
        candidateName: 'Nguyễn Văn A',
        newStatus: 'REJECTED',
      });
    });

    it('returns 200 with empty rejected array and 0 emails when all items are skipped', async () => {
      const { service, companies, repo, notifications } = makeService();
      companies.findByOwnerId.mockResolvedValue({ id: COMPANY_ID } as never);
      repo.ownsJob.mockResolvedValue(true);
      repo.rejectSingleInJob.mockResolvedValueOnce({
        ok: false,
        reason: 'FINAL_STATUS',
        status: 'REJECTED',
      });

      const res = await service.bulkRejectApplications(RECRUITER_ID, JOB_ID, {
        applicationIds: [APP_ID],
      });

      expect(res).toEqual({
        rejected: [],
        skipped: [{ id: APP_ID, reason: 'FINAL_STATUS', status: 'REJECTED' }],
      });
      expect(
        notifications.enqueueApplicationStatusChanged,
      ).not.toHaveBeenCalled();
    });
  });
});
