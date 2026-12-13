import { parseDateOnly } from '../common/date-vn.js';
import { escapeLike, type SearchRepository } from './search.repository.js';
import { searchJobsQuerySchema, type JobCardRow } from './search.schemas.js';
import { SearchService } from './search.service.js';

const NOW = new Date('2026-12-13T00:00:00.000Z');
const ROW: JobCardRow = {
  id: '01955555-5555-7555-8555-555555555510',
  title: 'Backend Fresher NodeJS',
  companyId: '01955555-5555-7555-8555-555555555511',
  companyName: 'Công ty ABC',
  location: 'TP. Hồ Chí Minh',
  workMode: 'HYBRID',
  level: 'FRESHER',
  salaryMin: 10_000_000,
  salaryMax: 15_000_000,
  currency: 'VND',
  deadline: parseDateOnly('2099-12-31'),
  publishedAt: NOW,
  requiredSkills: ['nodejs', 'typescript'],
};

describe('escapeLike', () => {
  it('escapes %, _, and \\ literally', () => {
    expect(escapeLike('100%_a\\b')).toBe('100\\%\\_a\\\\b');
  });
});

describe('searchJobsQuerySchema (JOB-05)', () => {
  it('treats empty numeric query params as undefined instead of 0', () => {
    const parsed = searchJobsQuerySchema.parse({
      salaryMin: '',
      salaryMax: '',
      page: '',
      pageSize: '',
    });
    expect(parsed).toEqual({
      salaryMin: undefined,
      salaryMax: undefined,
      page: undefined,
      pageSize: undefined,
    });
  });

  it('rejects salary above INT4 max and page above 10,000', () => {
    expect(
      searchJobsQuerySchema.safeParse({ salaryMin: '2147483648' }).success,
    ).toBe(false);
    expect(
      searchJobsQuerySchema.safeParse({ salaryMax: '2147483648' }).success,
    ).toBe(false);
    expect(searchJobsQuerySchema.safeParse({ page: '10001' }).success).toBe(
      false,
    );
  });
});

describe('SearchService', () => {
  let repo: { searchKeyword: ReturnType<typeof vi.fn> };
  let service: SearchService;

  beforeEach(() => {
    repo = {
      searchKeyword: vi.fn().mockResolvedValue({ rows: [ROW], total: 1 }),
    };
    service = new SearchService(repo as unknown as SearchRepository);
  });

  it('defaults page=1, pageSize=20, sort=newest, mode=keyword, fallback=false', async () => {
    const res = await service.searchJobs({});

    expect(repo.searchKeyword).toHaveBeenCalledWith(
      expect.objectContaining({
        page: 1,
        pageSize: 20,
        sort: 'newest',
        q: undefined,
      }),
    );
    expect(res.meta).toEqual({
      page: 1,
      pageSize: 20,
      total: 1,
      mode: 'keyword',
      fallback: false,
    });
    expect(res.data[0]).toMatchObject({
      id: ROW.id,
      company: { id: ROW.companyId, name: ROW.companyName },
      currency: 'VND',
      deadline: '2099-12-31',
      publishedAt: NOW.toISOString(),
    });
  });

  it('rejects salaryMin > salaryMax with 400 VALIDATION_ERROR', async () => {
    await expect(
      service.searchJobs({ salaryMin: 20_000_000, salaryMax: 10_000_000 }),
    ).rejects.toMatchObject({
      status: 400,
      code: 'VALIDATION_ERROR',
      details: [expect.objectContaining({ field: 'salaryMax' })],
    });
    expect(repo.searchKeyword).not.toHaveBeenCalled();
  });

  it('rejects mode=semantic with non-empty q shorter than 3 characters (UC-06)', async () => {
    await expect(
      service.searchJobs({ mode: 'semantic', q: 'js' }),
    ).rejects.toMatchObject({
      status: 400,
      code: 'VALIDATION_ERROR',
      details: [expect.objectContaining({ field: 'q' })],
    });
  });

  it('falls back to keyword with fallback=true for mode=semantic with q, and fallback=false when q is empty', async () => {
    const withQuery = await service.searchJobs({
      mode: 'semantic',
      q: 'backend nodejs',
      sort: 'salary',
    });
    expect(withQuery.meta).toMatchObject({ mode: 'keyword', fallback: true });
    expect(repo.searchKeyword).toHaveBeenLastCalledWith(
      expect.objectContaining({ sort: 'newest' }),
    );

    const withoutQuery = await service.searchJobs({ mode: 'semantic', q: '' });
    expect(withoutQuery.meta).toMatchObject({
      mode: 'keyword',
      fallback: false,
    });
  });
});
