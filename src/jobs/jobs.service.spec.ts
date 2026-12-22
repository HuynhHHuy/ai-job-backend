import type { Queue } from 'bullmq';
import { parseDateOnly, todayVn } from '../common/date-vn.js';
import type { CompaniesRepository } from '../companies/companies.repository.js';
import type { JobEmbedJobData } from './job-embed.processor.js';
import { createJobSchema, type JobRow } from './job.schemas.js';
import type { JobsRepository } from './jobs.repository.js';
import { JobsService, normalizeSkills } from './jobs.service.js';

const NOW = new Date('2026-12-12T00:00:00.000Z');
const USER_ID = '01955555-5555-7555-8555-555555555501';
const COMPANY_ID = '01955555-5555-7555-8555-555555555502';
const JOB_ID = '01955555-5555-7555-8555-555555555503';

const TODAY = todayVn();
const FUTURE_DEADLINE = '2099-12-31';
const PAST_DEADLINE = '2020-01-01';

function makeJobRow(overrides: Partial<JobRow> = {}): JobRow {
  return {
    id: JOB_ID,
    companyId: COMPANY_ID,
    title: 'Backend Fresher NodeJS',
    description: 'Xây dựng API với NestJS.',
    requirements: 'Biết TypeScript và SQL.',
    requiredSkills: ['nodejs', 'typescript'],
    niceToHaveSkills: ['docker'],
    location: 'TP. Hồ Chí Minh',
    workMode: 'HYBRID',
    level: 'FRESHER',
    salaryMin: 10_000_000,
    salaryMax: 15_000_000,
    currency: 'VND',
    deadline: parseDateOnly(FUTURE_DEADLINE),
    status: 'DRAFT',
    publishedAt: null,
    hiddenAt: null,
    hiddenReason: null,
    deletedAt: null,
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  };
}

describe('normalizeSkills (JOB-02 AC4)', () => {
  it('lowercases, trims, and deduplicates while preserving order', () => {
    expect(
      normalizeSkills(['  NodeJS ', 'TypeScript', 'nodejs', 'SQL']),
    ).toEqual(['nodejs', 'typescript', 'sql']);
  });
});

describe('createJobSchema (JOB-02)', () => {
  it('rejects salary bounds above Postgres INT4 max', () => {
    const base = {
      title: 'Backend Fresher NodeJS',
      description: 'Xây dựng API.',
      requirements: 'Biết SQL.',
      requiredSkills: ['nodejs'],
      location: 'TP. Hồ Chí Minh',
      workMode: 'HYBRID',
      level: 'FRESHER',
      deadline: TODAY,
    };
    expect(
      createJobSchema.safeParse({ ...base, salaryMin: 2_147_483_648 }).success,
    ).toBe(false);
    expect(
      createJobSchema.safeParse({ ...base, salaryMax: 2_147_483_648 }).success,
    ).toBe(false);
  });
});

describe('JobsService', () => {
  let jobsRepo: {
    findByIdForCompany: ReturnType<typeof vi.fn>;
    findByCompany: ReturnType<typeof vi.fn>;
    getApplicationCounts: ReturnType<typeof vi.fn>;
    findPublicById: ReturnType<typeof vi.fn>;
    hasCandidateApplied: ReturnType<typeof vi.fn>;
    create: ReturnType<typeof vi.fn>;
    updateForCompany: ReturnType<typeof vi.fn>;
    updateStatusForCompany: ReturnType<typeof vi.fn>;
    softDeleteForCompany: ReturnType<typeof vi.fn>;
    hasApplications: ReturnType<typeof vi.fn>;
  };
  let companiesRepo: {
    findByOwnerId: ReturnType<typeof vi.fn>;
  };
  let embedQueue: { add: ReturnType<typeof vi.fn> };
  let service: JobsService;

  beforeEach(() => {
    jobsRepo = {
      findByIdForCompany: vi.fn(),
      findByCompany: vi.fn().mockResolvedValue({ rows: [], total: 0 }),
      getApplicationCounts: vi.fn().mockResolvedValue(new Map()),
      findPublicById: vi.fn(),
      hasCandidateApplied: vi.fn().mockResolvedValue(false),
      create: vi.fn(),
      updateForCompany: vi.fn(),
      updateStatusForCompany: vi.fn(),
      softDeleteForCompany: vi.fn().mockResolvedValue(true),
      hasApplications: vi.fn().mockResolvedValue(false),
    };
    companiesRepo = {
      findByOwnerId: vi.fn(),
    };
    embedQueue = { add: vi.fn().mockResolvedValue(undefined) };
    service = new JobsService(
      jobsRepo as unknown as JobsRepository,
      companiesRepo as unknown as CompaniesRepository,
      embedQueue as unknown as Queue<JobEmbedJobData>,
    );
  });

  const validCreateBody = {
    title: 'Backend Fresher NodeJS',
    description: 'Xây dựng API với NestJS.',
    requirements: 'Biết TypeScript và SQL.',
    requiredSkills: ['NodeJS', 'TypeScript', 'nodejs'],
    niceToHaveSkills: ['Docker'],
    location: 'TP. Hồ Chí Minh',
    workMode: 'HYBRID' as const,
    level: 'FRESHER' as const,
    salaryMin: 10_000_000,
    salaryMax: 15_000_000,
    deadline: TODAY,
  };

  describe('createJob (JOB-02)', () => {
    it('throws 422 COMPANY_REQUIRED when recruiter has no company (JOB-01 AC1)', async () => {
      companiesRepo.findByOwnerId.mockResolvedValue(null);

      await expect(
        service.createJob(USER_ID, validCreateBody),
      ).rejects.toMatchObject({
        status: 422,
        code: 'COMPANY_REQUIRED',
      });
    });

    it('creates a DRAFT job with normalized skills and accepts today as deadline (OQ-10)', async () => {
      companiesRepo.findByOwnerId.mockResolvedValue({ id: COMPANY_ID });
      jobsRepo.create.mockResolvedValue(
        makeJobRow({ deadline: parseDateOnly(TODAY) }),
      );

      const res = await service.createJob(USER_ID, validCreateBody);

      expect(jobsRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({
          companyId: COMPANY_ID,
          createdById: USER_ID,
          requiredSkills: ['nodejs', 'typescript'],
          niceToHaveSkills: ['docker'],
          currency: 'VND',
          deadline: parseDateOnly(TODAY),
        }),
      );
      expect(res.status).toBe('DRAFT');
      expect(res.deadline).toBe(TODAY);
      expect(res.isExpired).toBe(false);
    });

    it('rejects salaryMin > salaryMax, past deadline, and overlapping skills (JOB-02 AC2, AC4)', async () => {
      companiesRepo.findByOwnerId.mockResolvedValue({ id: COMPANY_ID });

      await expect(
        service.createJob(USER_ID, {
          ...validCreateBody,
          salaryMin: 20_000_000,
          salaryMax: 15_000_000,
          deadline: PAST_DEADLINE,
          niceToHaveSkills: ['TYPESCRIPT'],
        }),
      ).rejects.toMatchObject({
        status: 400,
        code: 'VALIDATION_ERROR',
        details: expect.arrayContaining([
          expect.objectContaining({ field: 'salaryMax' }),
          expect.objectContaining({ field: 'deadline' }),
          expect.objectContaining({ field: 'niceToHaveSkills' }),
        ]),
      });
      expect(jobsRepo.create).not.toHaveBeenCalled();
    });
  });

  describe('updateJob (JOB-03)', () => {
    it('throws 404 JOB_NOT_FOUND when recruiter has no company or does not own the job', async () => {
      companiesRepo.findByOwnerId.mockResolvedValue(null);
      await expect(
        service.updateJob(USER_ID, JOB_ID, { title: 'Tiêu đề mới' }),
      ).rejects.toMatchObject({ status: 404, code: 'JOB_NOT_FOUND' });

      companiesRepo.findByOwnerId.mockResolvedValue({ id: COMPANY_ID });
      jobsRepo.findByIdForCompany.mockResolvedValue(null);
      await expect(
        service.updateJob(USER_ID, JOB_ID, { title: 'Tiêu đề mới' }),
      ).rejects.toMatchObject({ status: 404, code: 'JOB_NOT_FOUND' });
    });

    it('validates merged salary and skills against existing values', async () => {
      companiesRepo.findByOwnerId.mockResolvedValue({ id: COMPANY_ID });
      jobsRepo.findByIdForCompany.mockResolvedValue(makeJobRow());

      await expect(
        service.updateJob(USER_ID, JOB_ID, {
          salaryMin: 20_000_000,
          niceToHaveSkills: ['NodeJS'],
        }),
      ).rejects.toMatchObject({
        status: 400,
        code: 'VALIDATION_ERROR',
        details: expect.arrayContaining([
          expect.objectContaining({ field: 'salaryMax' }),
          expect.objectContaining({ field: 'niceToHaveSkills' }),
        ]),
      });
      expect(jobsRepo.updateForCompany).not.toHaveBeenCalled();
    });

    it('allows editing an expired OPEN job when deadline is omitted, and computes isExpired', async () => {
      const expiredRow = makeJobRow({
        status: 'OPEN',
        deadline: parseDateOnly(PAST_DEADLINE),
        publishedAt: NOW,
      });
      companiesRepo.findByOwnerId.mockResolvedValue({ id: COMPANY_ID });
      jobsRepo.findByIdForCompany.mockResolvedValue(expiredRow);
      jobsRepo.updateForCompany.mockResolvedValue({
        ...expiredRow,
        title: 'Tiêu đề đã sửa',
      });

      const res = await service.updateJob(USER_ID, JOB_ID, {
        title: 'Tiêu đề đã sửa',
      });

      expect(res.title).toBe('Tiêu đề đã sửa');
      expect(res.isExpired).toBe(true);
      expect(res.scoredApplicationCount).toBe(0);
    });

    it('rejects a past deadline when deadline is explicitly provided in PATCH', async () => {
      companiesRepo.findByOwnerId.mockResolvedValue({ id: COMPANY_ID });
      jobsRepo.findByIdForCompany.mockResolvedValue(makeJobRow());

      await expect(
        service.updateJob(USER_ID, JOB_ID, { deadline: PAST_DEADLINE }),
      ).rejects.toMatchObject({
        status: 400,
        code: 'VALIDATION_ERROR',
        details: [expect.objectContaining({ field: 'deadline' })],
      });
    });
  });

  describe('getMyJob (JOB-03)', () => {
    it('returns recruiter job detail with scoredApplicationCount', async () => {
      companiesRepo.findByOwnerId.mockResolvedValue({ id: COMPANY_ID });
      jobsRepo.findByIdForCompany.mockResolvedValue(makeJobRow());

      const res = await service.getMyJob(USER_ID, JOB_ID);

      expect(res.id).toBe(JOB_ID);
      expect(res.scoredApplicationCount).toBe(0);
    });
  });

  describe('background embedding (AI-03 AC1)', () => {
    const open = makeJobRow({ status: 'OPEN' });

    beforeEach(() => {
      companiesRepo.findByOwnerId.mockResolvedValue({ id: COMPANY_ID });
      jobsRepo.findByIdForCompany.mockResolvedValue(open);
    });

    it('enqueues when an OPEN job changes embedded content, not other fields', async () => {
      jobsRepo.updateForCompany.mockResolvedValue({
        ...open,
        location: 'Hà Nội',
      });
      await service.updateJob(USER_ID, JOB_ID, { location: 'Hà Nội' });
      expect(embedQueue.add).not.toHaveBeenCalled();
      expect(jobsRepo.updateForCompany.mock.lastCall?.[3]).toEqual({
        location: 'Hà Nội',
      });

      jobsRepo.updateForCompany.mockResolvedValue({
        ...open,
        title: 'Tên mới',
      });
      await service.updateJob(USER_ID, JOB_ID, { title: 'Tên mới' });
      expect(embedQueue.add).toHaveBeenCalledWith(
        'embed-job',
        { jobId: JOB_ID },
        { jobId: `embed-${JOB_ID}-${NOW.getTime()}` },
      );
      expect(jobsRepo.updateForCompany.mock.lastCall?.[3]).toEqual({
        title: 'Tên mới',
        embeddingModel: null,
        embeddingHash: null,
      });
    });

    it('waits for publish or reopen when the edited job is not OPEN', async () => {
      const closed = makeJobRow({ status: 'CLOSED' });
      jobsRepo.findByIdForCompany.mockResolvedValue(closed);
      jobsRepo.updateForCompany.mockResolvedValue({
        ...closed,
        title: 'Tên mới',
      });
      await service.updateJob(USER_ID, JOB_ID, { title: 'Tên mới' });
      expect(embedQueue.add).not.toHaveBeenCalled();

      jobsRepo.updateStatusForCompany.mockResolvedValue(open);
      await service.reopenJob(USER_ID, JOB_ID);
      expect(embedQueue.add).toHaveBeenCalledOnce();
    });

    it('still publishes when the queue is down', async () => {
      jobsRepo.findByIdForCompany.mockResolvedValue(makeJobRow());
      jobsRepo.updateStatusForCompany.mockResolvedValue(open);
      embedQueue.add.mockRejectedValue(new Error('redis down'));
      await expect(service.publishJob(USER_ID, JOB_ID)).resolves.toMatchObject({
        status: 'OPEN',
      });
    });
  });

  describe('publishJob (JOB-03, BR-04)', () => {
    it('publishes a DRAFT job with valid deadline and records publishedAt', async () => {
      companiesRepo.findByOwnerId.mockResolvedValue({ id: COMPANY_ID });
      jobsRepo.findByIdForCompany.mockResolvedValue(
        makeJobRow({ status: 'DRAFT', deadline: parseDateOnly(TODAY) }),
      );
      jobsRepo.updateStatusForCompany.mockResolvedValue(
        makeJobRow({
          status: 'OPEN',
          deadline: parseDateOnly(TODAY),
          publishedAt: NOW,
        }),
      );

      const res = await service.publishJob(USER_ID, JOB_ID);

      expect(jobsRepo.updateStatusForCompany).toHaveBeenCalledWith(
        JOB_ID,
        COMPANY_ID,
        'DRAFT',
        'OPEN',
        expect.any(Date),
      );
      expect(res.status).toBe('OPEN');
      expect(res.publishedAt).toBe(NOW.toISOString());
    });

    it('rejects non-DRAFT jobs with 422 INVALID_STATUS_TRANSITION and currentStatus', async () => {
      companiesRepo.findByOwnerId.mockResolvedValue({ id: COMPANY_ID });
      jobsRepo.findByIdForCompany.mockResolvedValue(
        makeJobRow({ status: 'OPEN' }),
      );

      await expect(service.publishJob(USER_ID, JOB_ID)).rejects.toMatchObject({
        status: 422,
        code: 'INVALID_STATUS_TRANSITION',
        meta: { currentStatus: 'OPEN' },
      });
    });

    it('rejects a DRAFT job whose deadline has passed with 422 JOB_DEADLINE_PASSED', async () => {
      companiesRepo.findByOwnerId.mockResolvedValue({ id: COMPANY_ID });
      jobsRepo.findByIdForCompany.mockResolvedValue(
        makeJobRow({ status: 'DRAFT', deadline: parseDateOnly(PAST_DEADLINE) }),
      );

      await expect(service.publishJob(USER_ID, JOB_ID)).rejects.toMatchObject({
        status: 422,
        code: 'JOB_DEADLINE_PASSED',
      });
    });
  });

  describe('closeJob (JOB-03 AC1, BR-04)', () => {
    it('closes an OPEN job', async () => {
      companiesRepo.findByOwnerId.mockResolvedValue({ id: COMPANY_ID });
      jobsRepo.findByIdForCompany.mockResolvedValue(
        makeJobRow({ status: 'OPEN', publishedAt: NOW }),
      );
      jobsRepo.updateStatusForCompany.mockResolvedValue(
        makeJobRow({ status: 'CLOSED', publishedAt: NOW }),
      );

      const res = await service.closeJob(USER_ID, JOB_ID);

      expect(jobsRepo.updateStatusForCompany).toHaveBeenCalledWith(
        JOB_ID,
        COMPANY_ID,
        'OPEN',
        'CLOSED',
      );
      expect(res.status).toBe('CLOSED');
    });

    it('rejects non-OPEN jobs with 422 INVALID_STATUS_TRANSITION', async () => {
      companiesRepo.findByOwnerId.mockResolvedValue({ id: COMPANY_ID });
      jobsRepo.findByIdForCompany.mockResolvedValue(
        makeJobRow({ status: 'DRAFT' }),
      );

      await expect(service.closeJob(USER_ID, JOB_ID)).rejects.toMatchObject({
        status: 422,
        code: 'INVALID_STATUS_TRANSITION',
        meta: { currentStatus: 'DRAFT' },
      });
    });
  });

  describe('reopenJob (JOB-03 AC5, BR-04)', () => {
    it('reopens a CLOSED job without changing publishedAt', async () => {
      companiesRepo.findByOwnerId.mockResolvedValue({ id: COMPANY_ID });
      jobsRepo.findByIdForCompany.mockResolvedValue(
        makeJobRow({
          status: 'CLOSED',
          publishedAt: NOW,
          deadline: parseDateOnly(FUTURE_DEADLINE),
        }),
      );
      jobsRepo.updateStatusForCompany.mockResolvedValue(
        makeJobRow({
          status: 'OPEN',
          publishedAt: NOW,
          deadline: parseDateOnly(FUTURE_DEADLINE),
        }),
      );

      const res = await service.reopenJob(USER_ID, JOB_ID);

      expect(jobsRepo.updateStatusForCompany).toHaveBeenCalledWith(
        JOB_ID,
        COMPANY_ID,
        'CLOSED',
        'OPEN',
      );
      expect(res.status).toBe('OPEN');
      expect(res.publishedAt).toBe(NOW.toISOString());
    });

    it('rejects a CLOSED job with past deadline (422 JOB_DEADLINE_PASSED)', async () => {
      companiesRepo.findByOwnerId.mockResolvedValue({ id: COMPANY_ID });
      jobsRepo.findByIdForCompany.mockResolvedValue(
        makeJobRow({
          status: 'CLOSED',
          deadline: parseDateOnly(PAST_DEADLINE),
        }),
      );

      await expect(service.reopenJob(USER_ID, JOB_ID)).rejects.toMatchObject({
        status: 422,
        code: 'JOB_DEADLINE_PASSED',
      });
    });

    it('rejects non-CLOSED jobs with 422 INVALID_STATUS_TRANSITION', async () => {
      companiesRepo.findByOwnerId.mockResolvedValue({ id: COMPANY_ID });
      jobsRepo.findByIdForCompany.mockResolvedValue(
        makeJobRow({ status: 'OPEN', deadline: parseDateOnly(PAST_DEADLINE) }),
      );

      await expect(service.reopenJob(USER_ID, JOB_ID)).rejects.toMatchObject({
        status: 422,
        code: 'INVALID_STATUS_TRANSITION',
        meta: { currentStatus: 'OPEN' },
      });
    });
  });

  describe('deleteJob (JOB-03 AC3)', () => {
    it('soft-deletes a job without applications', async () => {
      companiesRepo.findByOwnerId.mockResolvedValue({ id: COMPANY_ID });
      jobsRepo.findByIdForCompany.mockResolvedValue(makeJobRow());
      jobsRepo.hasApplications.mockResolvedValue(false);

      await service.deleteJob(USER_ID, JOB_ID);

      expect(jobsRepo.softDeleteForCompany).toHaveBeenCalledWith(
        JOB_ID,
        COMPANY_ID,
        expect.any(Date),
      );
    });

    it('rejects deleting a job that already has applications (422 JOB_HAS_APPLICATIONS)', async () => {
      companiesRepo.findByOwnerId.mockResolvedValue({ id: COMPANY_ID });
      jobsRepo.findByIdForCompany.mockResolvedValue(makeJobRow());
      jobsRepo.hasApplications.mockResolvedValue(true);

      await expect(service.deleteJob(USER_ID, JOB_ID)).rejects.toMatchObject({
        status: 422,
        code: 'JOB_HAS_APPLICATIONS',
      });
      expect(jobsRepo.softDeleteForCompany).not.toHaveBeenCalled();
    });

    it('handles concurrent delete/transition conflicts atomically', async () => {
      companiesRepo.findByOwnerId.mockResolvedValue({ id: COMPANY_ID });

      // Concurrent publish: atomic update misses because another request already published.
      jobsRepo.findByIdForCompany
        .mockResolvedValueOnce(
          makeJobRow({ status: 'DRAFT', deadline: parseDateOnly(TODAY) }),
        )
        .mockResolvedValueOnce(
          makeJobRow({ status: 'OPEN', publishedAt: NOW }),
        );
      jobsRepo.updateStatusForCompany.mockResolvedValueOnce(null);

      await expect(service.publishJob(USER_ID, JOB_ID)).rejects.toMatchObject({
        status: 422,
        code: 'INVALID_STATUS_TRANSITION',
        meta: { currentStatus: 'OPEN' },
      });

      // Concurrent soft-delete during update returns 404 JOB_NOT_FOUND.
      jobsRepo.findByIdForCompany.mockResolvedValueOnce(makeJobRow());
      jobsRepo.updateForCompany.mockResolvedValueOnce(null);
      await expect(
        service.updateJob(USER_ID, JOB_ID, { title: 'Tiêu đề mới' }),
      ).rejects.toMatchObject({ status: 404, code: 'JOB_NOT_FOUND' });

      // Another edit landed first: the job still exists, so 409.
      jobsRepo.findByIdForCompany
        .mockResolvedValueOnce(makeJobRow())
        .mockResolvedValueOnce(makeJobRow());
      jobsRepo.updateForCompany.mockResolvedValueOnce(null);
      await expect(
        service.updateJob(USER_ID, JOB_ID, { title: 'Tiêu đề mới' }),
      ).rejects.toMatchObject({ status: 409, code: 'JOB_MODIFIED' });
      expect(jobsRepo.updateForCompany).toHaveBeenLastCalledWith(
        JOB_ID,
        COMPANY_ID,
        makeJobRow().updatedAt,
        expect.objectContaining({ title: 'Tiêu đề mới' }),
      );

      // Concurrent soft-delete during delete returns 404 JOB_NOT_FOUND.
      jobsRepo.findByIdForCompany.mockResolvedValueOnce(makeJobRow());
      jobsRepo.hasApplications.mockResolvedValueOnce(false);
      jobsRepo.softDeleteForCompany.mockResolvedValueOnce(false);
      await expect(service.deleteJob(USER_ID, JOB_ID)).rejects.toMatchObject({
        status: 404,
        code: 'JOB_NOT_FOUND',
      });
    });
  });

  describe('getPublicJob (JOB-06)', () => {
    const publicRow = {
      ...makeJobRow({ status: 'OPEN', publishedAt: NOW }),
      company: {
        id: COMPANY_ID,
        name: 'Công ty ABC',
        description: null,
        website: null,
        address: null,
        size: null,
      },
    };

    it('returns 404 JOB_NOT_FOUND when job is missing, DRAFT, hidden, or deleted', async () => {
      jobsRepo.findPublicById.mockResolvedValue(null);

      await expect(service.getPublicJob(JOB_ID)).rejects.toMatchObject({
        status: 404,
        code: 'JOB_NOT_FOUND',
      });
    });

    it('returns viewerHasApplied = null for guests/recruiters and boolean for candidates', async () => {
      jobsRepo.findPublicById.mockResolvedValue(publicRow);

      const guest = await service.getPublicJob(JOB_ID);
      expect(guest.viewerHasApplied).toBeNull();
      expect(guest.isAcceptingApplications).toBe(true);
      expect(jobsRepo.hasCandidateApplied).not.toHaveBeenCalled();

      const recruiter = await service.getPublicJob(JOB_ID, {
        id: USER_ID,
        role: 'RECRUITER',
      });
      expect(recruiter.viewerHasApplied).toBeNull();

      jobsRepo.hasCandidateApplied.mockResolvedValue(true);
      const candidate = await service.getPublicJob(JOB_ID, {
        id: USER_ID,
        role: 'CANDIDATE',
      });
      expect(candidate.viewerHasApplied).toBe(true);
      expect(jobsRepo.hasCandidateApplied).toHaveBeenCalledWith(
        JOB_ID,
        USER_ID,
      );
    });

    it('sets isAcceptingApplications = false for CLOSED or expired OPEN jobs', async () => {
      jobsRepo.findPublicById.mockResolvedValue({
        ...publicRow,
        status: 'CLOSED',
      });
      const closed = await service.getPublicJob(JOB_ID);
      expect(closed.isAcceptingApplications).toBe(false);

      jobsRepo.findPublicById.mockResolvedValue({
        ...publicRow,
        status: 'OPEN',
        deadline: parseDateOnly(PAST_DEADLINE),
      });
      const expired = await service.getPublicJob(JOB_ID);
      expect(expired.isAcceptingApplications).toBe(false);
    });
  });

  describe('listMyJobs (JOB-04)', () => {
    it('returns an empty list when recruiter has no company yet', async () => {
      companiesRepo.findByOwnerId.mockResolvedValue(null);

      const res = await service.listMyJobs(USER_ID, {});
      expect(res).toEqual({
        data: [],
        meta: { page: 1, pageSize: 20, total: 0 },
      });
      expect(jobsRepo.findByCompany).not.toHaveBeenCalled();
    });

    it('attaches total/new application counts and isExpired flag', async () => {
      companiesRepo.findByOwnerId.mockResolvedValue({ id: COMPANY_ID });
      const expiredOpenJob = makeJobRow({
        status: 'OPEN',
        deadline: parseDateOnly(PAST_DEADLINE),
      });
      jobsRepo.findByCompany.mockResolvedValue({
        rows: [expiredOpenJob],
        total: 1,
      });
      jobsRepo.getApplicationCounts.mockResolvedValue(
        new Map([
          [
            JOB_ID,
            {
              applicationCount: 5,
              newApplicationCount: 2,
              scoredApplicationCount: 3,
            },
          ],
        ]),
      );

      const res = await service.listMyJobs(USER_ID, {
        status: 'OPEN',
        page: 1,
        pageSize: 10,
      });

      expect(res.meta).toEqual({ page: 1, pageSize: 10, total: 1 });
      expect(res.data[0]?.isExpired).toBe(true);
      expect(res.data[0]?.applicationCount).toBe(5);
      expect(res.data[0]?.newApplicationCount).toBe(2);
    });
  });
});
