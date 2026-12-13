import { Prisma } from '../generated/prisma/client.js';
import type { CompaniesRepository } from './companies.repository.js';
import { CompaniesService } from './companies.service.js';
import type { CompanyRow } from './company.schemas.js';

const NOW = new Date('2026-12-11T00:00:00.000Z');
const OWNER_ID = '01955555-5555-7555-8555-555555555551';

const ROW: CompanyRow = {
  id: '01955555-5555-7555-8555-555555555552',
  name: 'Công ty Phần mềm ABC',
  description: 'Xây dựng sản phẩm SaaS',
  website: 'https://abc.example.com',
  address: 'Quận 1, TP. Hồ Chí Minh',
  size: 'S_11_50',
  createdAt: NOW,
  updatedAt: NOW,
};

function prismaError(code: string) {
  return new Prisma.PrismaClientKnownRequestError('test', {
    code,
    clientVersion: '7.10.1',
  });
}

describe('CompaniesService', () => {
  let repo: {
    findByOwnerId: ReturnType<typeof vi.fn>;
    create: ReturnType<typeof vi.fn>;
    updateByOwnerId: ReturnType<typeof vi.fn>;
  };
  let service: CompaniesService;

  beforeEach(() => {
    repo = {
      findByOwnerId: vi.fn(),
      create: vi.fn(),
      updateByOwnerId: vi.fn(),
    };
    service = new CompaniesService(repo as unknown as CompaniesRepository);
  });

  describe('getMyCompany (JOB-01)', () => {
    it('returns the mapped company when it exists', async () => {
      repo.findByOwnerId.mockResolvedValue(ROW);

      const res = await service.getMyCompany(OWNER_ID);

      expect(repo.findByOwnerId).toHaveBeenCalledWith(OWNER_ID);
      expect(res).toEqual({
        id: ROW.id,
        name: ROW.name,
        description: ROW.description,
        website: ROW.website,
        address: ROW.address,
        size: ROW.size,
        createdAt: NOW.toISOString(),
        updatedAt: NOW.toISOString(),
      });
    });

    it('throws 404 COMPANY_NOT_FOUND when the recruiter has no company', async () => {
      repo.findByOwnerId.mockResolvedValue(null);

      await expect(service.getMyCompany(OWNER_ID)).rejects.toMatchObject({
        status: 404,
        code: 'COMPANY_NOT_FOUND',
      });
    });
  });

  describe('createMyCompany (JOB-01, BR-02)', () => {
    it('creates a company and defaults omitted optional fields to null', async () => {
      repo.create.mockResolvedValue({
        ...ROW,
        description: null,
        website: null,
        address: null,
        size: null,
      });

      const res = await service.createMyCompany(OWNER_ID, {
        name: ROW.name,
      });

      expect(repo.create).toHaveBeenCalledWith({
        ownerId: OWNER_ID,
        name: ROW.name,
        description: null,
        website: null,
        address: null,
        size: null,
      });
      expect(res.name).toBe(ROW.name);
      expect(res.description).toBeNull();
    });

    it('translates Prisma P2002 into 409 COMPANY_ALREADY_EXISTS (BR-02)', async () => {
      repo.create.mockRejectedValue(prismaError('P2002'));

      await expect(
        service.createMyCompany(OWNER_ID, { name: ROW.name }),
      ).rejects.toMatchObject({
        status: 409,
        code: 'COMPANY_ALREADY_EXISTS',
      });
    });

    it('rethrows unexpected repository errors', async () => {
      const unexpected = new Error('db down');
      repo.create.mockRejectedValue(unexpected);

      await expect(
        service.createMyCompany(OWNER_ID, { name: ROW.name }),
      ).rejects.toBe(unexpected);
    });
  });

  describe('updateMyCompany (JOB-01)', () => {
    it('updates provided fields and returns the mapped company', async () => {
      const updatedAt = new Date('2026-12-11T01:00:00.000Z');
      repo.updateByOwnerId.mockResolvedValue({
        ...ROW,
        website: null,
        updatedAt,
      });

      const res = await service.updateMyCompany(OWNER_ID, { website: null });

      expect(repo.updateByOwnerId).toHaveBeenCalledWith(OWNER_ID, {
        website: null,
      });
      expect(res.website).toBeNull();
      expect(res.updatedAt).toBe(updatedAt.toISOString());
    });

    it('translates Prisma P2025 into 404 COMPANY_NOT_FOUND', async () => {
      repo.updateByOwnerId.mockRejectedValue(prismaError('P2025'));

      await expect(
        service.updateMyCompany(OWNER_ID, { name: 'Tên mới' }),
      ).rejects.toMatchObject({
        status: 404,
        code: 'COMPANY_NOT_FOUND',
      });
    });

    it('rethrows unexpected repository errors', async () => {
      const unexpected = new Error('connection reset');
      repo.updateByOwnerId.mockRejectedValue(unexpected);

      await expect(
        service.updateMyCompany(OWNER_ID, { name: 'Tên mới' }),
      ).rejects.toBe(unexpected);
    });
  });
});
