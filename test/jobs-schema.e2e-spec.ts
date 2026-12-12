import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../src/generated/prisma/client.js';

// Tables companies, jobs and their constraints/indexes (S2-01, erd.md section 3).
describe.runIf(process.env.HAS_DATABASE)(
  'companies and jobs schema (e2e)',
  () => {
    let prisma: PrismaClient;

    beforeAll(() => {
      prisma = new PrismaClient({
        adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
      });
    });

    afterAll(async () => {
      await prisma.$disconnect();
    });

    const createRecruiter = (email: string) =>
      prisma.user.create({
        data: {
          email,
          passwordHash: 'x',
          role: 'RECRUITER',
          fullName: 'Nhà tuyển dụng',
        },
      });

    const baseJobInput = (companyId: string, createdById: string) => ({
      companyId,
      createdById,
      title: 'Backend Fresher NodeJS',
      description: 'Xây dựng API REST bằng NestJS và PostgreSQL.',
      requirements: 'Biết TypeScript, SQL cơ bản.',
      requiredSkills: ['nodejs', 'typescript', 'postgresql'],
      location: 'TP. Hồ Chí Minh',
      workMode: 'HYBRID' as const,
      level: 'FRESHER' as const,
      deadline: new Date('2027-01-31T00:00:00.000Z'),
    });

    describe('companies', () => {
      it('creates one company per recruiter with UUID v7 and enforces unique owner_id (BR-02)', async () => {
        const owner = await createRecruiter('hr-company@example.com');

        const company = await prisma.company.create({
          data: {
            ownerId: owner.id,
            name: 'Công ty Phần mềm ABC',
            size: 'S_11_50',
          },
        });

        expect(company.id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-/);
        expect(company).toMatchObject({
          ownerId: owner.id,
          name: 'Công ty Phần mềm ABC',
          size: 'S_11_50',
          description: null,
          website: null,
          address: null,
        });

        await expect(
          prisma.company.create({
            data: { ownerId: owner.id, name: 'Công ty thứ hai' },
          }),
        ).rejects.toMatchObject({ code: 'P2002' });

        // ON DELETE RESTRICT keeps the owner while a company references them.
        await expect(
          prisma.user.delete({ where: { id: owner.id } }),
        ).rejects.toThrow();
      });
    });

    describe('jobs', () => {
      it('applies defaults (DRAFT, VND, empty niceToHaveSkills) and enforces ON DELETE RESTRICT', async () => {
        const owner = await createRecruiter('hr-jobs@example.com');
        const company = await prisma.company.create({
          data: { ownerId: owner.id, name: 'Công ty Job Defaults' },
        });

        const job = await prisma.job.create({
          data: baseJobInput(company.id, owner.id),
        });

        expect(job.id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-/);
        expect(job).toMatchObject({
          status: 'DRAFT',
          currency: 'VND',
          requiredSkills: ['nodejs', 'typescript', 'postgresql'],
          niceToHaveSkills: [],
          salaryMin: null,
          salaryMax: null,
          publishedAt: null,
          hiddenAt: null,
          deletedAt: null,
        });
        expect(job.deadline.toISOString().slice(0, 10)).toBe('2027-01-31');

        await expect(
          prisma.company.delete({ where: { id: company.id } }),
        ).rejects.toThrow();
        await expect(
          prisma.user.delete({ where: { id: owner.id } }),
        ).rejects.toThrow();
      });

      it('enforces salary range and non-negative CHECK constraints (JOB-02 AC2)', async () => {
        const owner = await createRecruiter('hr-salary@example.com');
        const company = await prisma.company.create({
          data: { ownerId: owner.id, name: 'Công ty Salary Check' },
        });

        // Valid: equal min and max, or only one bound set.
        const equalSalary = await prisma.job.create({
          data: {
            ...baseJobInput(company.id, owner.id),
            salaryMin: 15_000_000,
            salaryMax: 15_000_000,
          },
        });
        expect(equalSalary.salaryMin).toBe(15_000_000);

        const onlyMin = await prisma.job.create({
          data: {
            ...baseJobInput(company.id, owner.id),
            salaryMin: 10_000_000,
            salaryMax: null,
          },
        });
        expect(onlyMin.salaryMax).toBeNull();

        // Invalid: salary_min > salary_max.
        await expect(
          prisma.job.create({
            data: {
              ...baseJobInput(company.id, owner.id),
              salaryMin: 20_000_000,
              salaryMax: 15_000_000,
            },
          }),
        ).rejects.toThrow(/jobs_salary_range_check/);

        // Invalid: negative salary_min or salary_max.
        await expect(
          prisma.job.create({
            data: {
              ...baseJobInput(company.id, owner.id),
              salaryMin: -1,
            },
          }),
        ).rejects.toThrow(/jobs_salary_min_non_negative_check/);

        await expect(
          prisma.job.create({
            data: {
              ...baseJobInput(company.id, owner.id),
              salaryMax: -100,
            },
          }),
        ).rejects.toThrow(/jobs_salary_max_non_negative_check/);
      });

      it('stores a 768-dimension pgvector embedding via raw SQL (ADR-004)', async () => {
        const owner = await createRecruiter('hr-embed@example.com');
        const company = await prisma.company.create({
          data: { ownerId: owner.id, name: 'Công ty Embed' },
        });
        const job = await prisma.job.create({
          data: baseJobInput(company.id, owner.id),
        });

        const vectorLiteral = `[${Array.from({ length: 768 }, (_, i) => (i === 0 ? 1 : 0)).join(',')}]`;
        await prisma.$executeRaw`
        UPDATE "jobs"
        SET "embedding" = ${vectorLiteral}::vector(768),
            "embedding_model" = 'gemini-embedding-001@768',
            "embedding_hash" = 'abc123'
        WHERE "id" = ${job.id}::uuid
      `;

        const [row] = await prisma.$queryRaw<{ dims: number }[]>`
        SELECT vector_dims("embedding") AS dims
        FROM "jobs"
        WHERE "id" = ${job.id}::uuid
      `;
        expect(row?.dims).toBe(768);
      });

      it('creates the expected btree, trgm GIN, array GIN, and partial indexes (erd.md)', async () => {
        const rows = await prisma.$queryRaw<
          { indexname: string; indexdef: string }[]
        >`
        SELECT indexname, indexdef
        FROM pg_indexes
        WHERE schemaname = 'public' AND tablename = 'jobs'
      `;
        const byName = new Map(rows.map((r) => [r.indexname, r.indexdef]));

        expect(byName.get('jobs_company_id_status_idx')).toMatch(
          /\(company_id, status\)/,
        );
        expect(byName.get('jobs_title_idx')).toMatch(
          /USING gin \(title gin_trgm_ops\)/i,
        );
        expect(byName.get('jobs_description_idx')).toMatch(
          /USING gin \(description gin_trgm_ops\)/i,
        );
        expect(byName.get('jobs_required_skills_idx')).toMatch(
          /USING gin \(required_skills\)/i,
        );
        expect(byName.get('jobs_nice_to_have_skills_idx')).toMatch(
          /USING gin \(nice_to_have_skills\)/i,
        );
        expect(byName.get('jobs_public_published_at_idx')).toMatch(
          /published_at DESC.*WHERE.*status = 'OPEN'::job_status.*deleted_at IS NULL.*hidden_at IS NULL/i,
        );
      });
    });
  },
);
