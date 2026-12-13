import { parseDateOnly, todayVn } from '../common/date-vn.js';
import type { CompaniesRepository } from '../companies/companies.repository.js';
import type { JobRow } from './job.schemas.js';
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

describe('JobsService', () => {
  let jobsRepo: {
    findByIdForCompany: ReturnType<typeof vi.fn>;
    create: ReturnType<typeof vi.fn>;
    update: ReturnType<typeof vi.fn>;
  };
  let companiesRepo: {
    findByOwnerId: ReturnType<typeof vi.fn>;
  };
  let service: JobsService;

  beforeEach(() => {
    jobsRepo = {
      findByIdForCompany: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
    };
    companiesRepo = {
      findByOwnerId: vi.fn(),
    };
    service = new JobsService(
      jobsRepo as unknown as JobsRepository,
      companiesRepo as unknown as CompaniesRepository,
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
      expect(jobsRepo.update).not.toHaveBeenCalled();
    });

    it('allows editing an expired OPEN job when deadline is omitted, and computes isExpired', async () => {
      const expiredRow = makeJobRow({
        status: 'OPEN',
        deadline: parseDateOnly(PAST_DEADLINE),
        publishedAt: NOW,
      });
      companiesRepo.findByOwnerId.mockResolvedValue({ id: COMPANY_ID });
      jobsRepo.findByIdForCompany.mockResolvedValue(expiredRow);
      jobsRepo.update.mockResolvedValue({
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
});
