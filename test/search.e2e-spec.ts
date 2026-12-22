import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { AiService } from '../src/ai/ai.service.js';
import { AppModule } from '../src/app.module.js';
import { parseDateOnly, todayVn } from '../src/common/date-vn.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { MAX_SEMANTIC_QUERIES } from '../src/search/search.service.js';
import { setupApp } from '../src/setup-app.js';

const PASSWORD = 'matkhau123';

// Public job search & public job detail (S2-05, JOB-05, JOB-06, OQ-20, OQ-24).
describe.runIf(process.env.HAS_DATABASE && process.env.HAS_REDIS)(
  'Public jobs search and detail (e2e)',
  () => {
    let app: NestExpressApplication<App>;
    let http: App;
    let prisma: PrismaService;
    let emailCount = 0;

    beforeAll(async () => {
      const moduleRef = await Test.createTestingModule({
        imports: [AppModule],
      }).compile();

      app = moduleRef.createNestApplication<NestExpressApplication<App>>();
      setupApp(app);
      await app.init();
      http = app.getHttpServer();
      prisma = app.get(PrismaService);
    });

    afterAll(async () => {
      await app.close();
    });

    async function registerToken(role: 'CANDIDATE' | 'RECRUITER') {
      emailCount += 1;
      const res = await request(http)
        .post('/api/v1/auth/register')
        .send({
          email: `search-${role.toLowerCase()}-${emailCount}@example.com`,
          password: PASSWORD,
          fullName: 'Người Dùng',
          role,
        })
        .expect(201);
      return (res.body as { accessToken: string }).accessToken;
    }

    async function createRecruiterWithCompany(name: string) {
      const token = await registerToken('RECRUITER');
      await request(http)
        .post('/api/v1/me/company')
        .set('Authorization', `Bearer ${token}`)
        .send({
          name,
          description: 'Mô tả công ty',
          website: 'https://company.example.com',
          address: 'Quận 1, TP. Hồ Chí Minh',
          size: 'S_11_50',
        })
        .expect(201);
      return token;
    }

    async function createJob(
      token: string,
      overrides: Record<string, unknown> = {},
      publish = true,
    ) {
      const created = await request(http)
        .post('/api/v1/jobs')
        .set('Authorization', `Bearer ${token}`)
        .send({
          title: 'Backend Fresher NodeJS',
          description: 'Xây dựng API với NestJS và PostgreSQL.',
          requirements: 'Biết TypeScript và SQL.',
          requiredSkills: ['nodejs', 'typescript'],
          niceToHaveSkills: ['docker'],
          location: 'TP. Hồ Chí Minh',
          workMode: 'HYBRID',
          level: 'FRESHER',
          salaryMin: 10_000_000,
          salaryMax: 15_000_000,
          deadline: todayVn(),
          ...overrides,
        })
        .expect(201);
      const id = (created.body as { id: string }).id;
      if (publish) {
        await request(http)
          .post(`/api/v1/jobs/${id}/publish`)
          .set('Authorization', `Bearer ${token}`)
          .expect(200);
      }
      return id;
    }

    describe('GET /api/v1/jobs/:id (JOB-06, OQ-24)', () => {
      it('serves OPEN and CLOSED jobs to guests and candidates, and hides DRAFT/hidden/deleted with 404', async () => {
        const recruiterToken =
          await createRecruiterWithCompany('Công ty Public');
        const candidateToken = await registerToken('CANDIDATE');

        const draftId = await createJob(
          recruiterToken,
          { title: 'Tin Nháp' },
          false,
        );
        const openId = await createJob(
          recruiterToken,
          { title: 'Tin Đang Mở' },
          true,
        );
        const closedId = await createJob(
          recruiterToken,
          { title: 'Tin Đã Đóng' },
          true,
        );
        await request(http)
          .post(`/api/v1/jobs/${closedId}/close`)
          .set('Authorization', `Bearer ${recruiterToken}`)
          .expect(200);

        const hiddenId = await createJob(
          recruiterToken,
          { title: 'Tin Bị Ẩn' },
          true,
        );
        await prisma.job.update({
          where: { id: hiddenId },
          data: { hiddenAt: new Date(), hiddenReason: 'Vi phạm' },
        });

        const deletedId = await createJob(
          recruiterToken,
          { title: 'Tin Đã Xoá' },
          true,
        );
        await request(http)
          .delete(`/api/v1/jobs/${deletedId}`)
          .set('Authorization', `Bearer ${recruiterToken}`)
          .expect(204);

        // Guest sees OPEN job with viewerHasApplied = null.
        const openRes = await request(http)
          .get(`/api/v1/jobs/${openId}`)
          .expect(200);
        expect(openRes.body).toMatchObject({
          id: openId,
          status: 'OPEN',
          isAcceptingApplications: true,
          viewerHasApplied: null,
          company: { name: 'Công ty Public', size: 'S_11_50' },
        });

        // Candidate sees viewerHasApplied = false (boolean).
        const candRes = await request(http)
          .get(`/api/v1/jobs/${openId}`)
          .set('Authorization', `Bearer ${candidateToken}`)
          .expect(200);
        expect(candRes.body).toMatchObject({ viewerHasApplied: false });

        // Recruiter sees viewerHasApplied = null.
        const recRes = await request(http)
          .get(`/api/v1/jobs/${openId}`)
          .set('Authorization', `Bearer ${recruiterToken}`)
          .expect(200);
        expect(recRes.body).toMatchObject({ viewerHasApplied: null });

        // CLOSED job is still readable with isAcceptingApplications = false.
        const closedRes = await request(http)
          .get(`/api/v1/jobs/${closedId}`)
          .expect(200);
        expect(closedRes.body).toMatchObject({
          id: closedId,
          status: 'CLOSED',
          isAcceptingApplications: false,
        });

        // DRAFT, hidden, deleted -> 404 even for owner.
        for (const id of [draftId, hiddenId, deletedId]) {
          const res = await request(http)
            .get(`/api/v1/jobs/${id}`)
            .set('Authorization', `Bearer ${recruiterToken}`)
            .expect(404);
          expect(res.body).toMatchObject({ code: 'JOB_NOT_FOUND' });
        }

        // Invalid Authorization header -> 401 UNAUTHENTICATED (OQ-24).
        const badToken = await request(http)
          .get(`/api/v1/jobs/${openId}`)
          .set('Authorization', 'Bearer invalid.token.here')
          .expect(401);
        expect(badToken.body).toMatchObject({ code: 'UNAUTHENTICATED' });
      });
    });

    describe('GET /api/v1/search/jobs (JOB-05, OQ-20)', () => {
      it('filters only visible OPEN jobs, supports keyword/location/workMode/level/salary, sorting, and pagination', async () => {
        const token = await createRecruiterWithCompany('Công ty Search');

        // Visible job 1: high salary, REMOTE, SENIOR, Python/Kubernetes
        const jobHigh = await createJob(token, {
          title: 'Senior Python Platform Engineer',
          description: 'Xây dựng hệ thống phân tán và dữ liệu lớn.',
          requiredSkills: ['python', 'postgresql'],
          niceToHaveSkills: ['kubernetes'],
          location: 'Hà Nội',
          workMode: 'REMOTE',
          level: 'SENIOR',
          salaryMin: 30_000_000,
          salaryMax: 50_000_000,
        });

        // Visible job 2: mid salary, HYBRID, JUNIOR, NodeJS
        const jobMid = await createJob(token, {
          title: 'Junior Backend Developer',
          description: 'Phát triển microservices với NestJS.',
          requiredSkills: ['nodejs', 'typescript'],
          niceToHaveSkills: ['redis'],
          location: 'TP. Hồ Chí Minh',
          workMode: 'HYBRID',
          level: 'JUNIOR',
          salaryMin: 12_000_000,
          salaryMax: 18_000_000,
        });

        // Visible job 3: no salary specified
        const jobNoSalary = await createJob(token, {
          title: 'Frontend Intern React',
          description: 'Làm việc với Next.js và Tailwind.',
          requiredSkills: ['react', 'typescript'],
          niceToHaveSkills: [],
          location: 'Đà Nẵng',
          workMode: 'ONSITE',
          level: 'INTERN',
          salaryMin: null,
          salaryMax: null,
        });

        // Excluded: expired OPEN job
        const expiredId = await createJob(token, {
          title: 'Expired Python Role',
          requiredSkills: ['python'],
        });
        await prisma.job.update({
          where: { id: expiredId },
          data: { deadline: parseDateOnly('2020-01-01') },
        });

        // Set deterministic publishedAt ordering: jobMid newest, then jobNoSalary, then jobHigh.
        await prisma.job.update({
          where: { id: jobHigh },
          data: { publishedAt: new Date('2026-12-10T00:00:00.000Z') },
        });
        await prisma.job.update({
          where: { id: jobNoSalary },
          data: { publishedAt: new Date('2026-12-11T00:00:00.000Z') },
        });
        await prisma.job.update({
          where: { id: jobMid },
          data: { publishedAt: new Date('2026-12-12T00:00:00.000Z') },
        });

        // Keyword search in nice_to_have_skills (case-insensitive) excludes expired job.
        const bySkill = await request(http)
          .get('/api/v1/search/jobs')
          .query({ q: 'KUBERNETES' })
          .expect(200);
        expect(bySkill.body).toMatchObject({
          meta: {
            page: 1,
            pageSize: 20,
            total: 1,
            mode: 'keyword',
            fallback: false,
          },
        });
        expect(
          (bySkill.body as { data: { id: string }[] }).data.map((j) => j.id),
        ).toEqual([jobHigh]);

        // Part of a skill matches too (JOB-05 AC3): 'kube' finds 'kubernetes'.
        const bySkillPart = await request(http)
          .get('/api/v1/search/jobs')
          .query({ q: 'Kube' })
          .expect(200);
        expect(
          (bySkillPart.body as { data: { id: string }[] }).data.map(
            (j) => j.id,
          ),
        ).toEqual([jobHigh]);

        // Filter by location (case-insensitive substring) + workMode + level.
        const byFilters = await request(http)
          .get('/api/v1/search/jobs')
          .query({
            location: 'hồ chí minh',
            workMode: 'HYBRID',
            level: 'JUNIOR',
          })
          .expect(200);
        expect(
          (byFilters.body as { data: { id: string }[] }).data.map((j) => j.id),
        ).toEqual([jobMid]);

        // Salary range overlap excludes no-salary job (OQ-20).
        const bySalary = await request(http)
          .get('/api/v1/search/jobs')
          .query({ salaryMin: 16_000_000, salaryMax: 25_000_000 })
          .expect(200);
        expect(
          (bySalary.body as { data: { id: string }[] }).data.map((j) => j.id),
        ).toEqual([jobMid]);

        // Sort by salary: highest salaryMax first, null salary last (JOB-05 AC2).
        const sortedSalary = await request(http)
          .get('/api/v1/search/jobs')
          .query({ sort: 'salary', q: ' ' })
          .expect(200);
        const salaryIds = (
          sortedSalary.body as { data: { id: string }[] }
        ).data.map((j) => j.id);
        expect(salaryIds.indexOf(jobHigh)).toBeLessThan(
          salaryIds.indexOf(jobMid),
        );
        expect(salaryIds.indexOf(jobMid)).toBeLessThan(
          salaryIds.indexOf(jobNoSalary),
        );

        // Pagination: pageSize=1, page=2.
        const paged = await request(http)
          .get('/api/v1/search/jobs')
          .query({ sort: 'newest', page: 2, pageSize: 1 })
          .expect(200);
        expect(paged.body).toMatchObject({
          meta: { page: 2, pageSize: 1 },
        });
        expect((paged.body as { data: unknown[] }).data).toHaveLength(1);

        // Empty numeric query params are ignored instead of coercing to 0.
        const emptyNumeric = await request(http)
          .get('/api/v1/search/jobs')
          .query({ salaryMin: '', salaryMax: '', page: '', pageSize: '' })
          .expect(200);
        expect(
          (emptyNumeric.body as { data: { id: string }[] }).data.map(
            (j) => j.id,
          ),
        ).toContain(jobNoSalary);

        // Overflow page returns 400 VALIDATION_ERROR instead of 500.
        const hugePage = await request(http)
          .get('/api/v1/search/jobs')
          .query({ page: '10001' })
          .expect(400);
        expect(hugePage.body).toMatchObject({ code: 'VALIDATION_ERROR' });

        // NUL would reach PostgreSQL and answer 500.
        const nul = await request(http)
          .get('/api/v1/search/jobs?q=%00')
          .expect(400);
        expect(nul.body).toMatchObject({ code: 'VALIDATION_ERROR' });

        // Unknown query parameter rejected (api-spec.md section 1.4).
        const badParam = await request(http)
          .get('/api/v1/search/jobs')
          .query({ unknownFilter: 'x' })
          .expect(400);
        expect(badParam.body).toMatchObject({ code: 'VALIDATION_ERROR' });

        // Invalid Authorization header -> 401 UNAUTHENTICATED.
        const badAuth = await request(http)
          .get('/api/v1/search/jobs')
          .set('Authorization', 'Bearer bad')
          .expect(401);
        expect(badAuth.body).toMatchObject({ code: 'UNAUTHENTICATED' });
      });
    });

    describe('GET /api/v1/search/jobs?mode=semantic (S6-06, AI-03)', () => {
      it('ranks matching jobs by similarity, applies filters, and pages past ef_search', async () => {
        const q = 'thực tập sinh làm máy chủ';
        const recruiter = await createRecruiterWithCompany('Công ty Ngữ Nghĩa');
        const candidate = await registerToken('CANDIDATE');
        const ai = app.get(AiService, { strict: false });
        const { vector } = await ai.embed({ text: q });

        const location = 'Huế';
        const near = await createJob(recruiter, { location });
        const far = await createJob(recruiter, { location });
        const farIntern = await createJob(recruiter, {
          location,
          level: 'INTERN',
        });
        const otherModel = await createJob(recruiter, { location });
        await createJob(recruiter, { location }); // No vector yet.
        const setVector = (id: string, sign: number, model: string) =>
          prisma.$executeRaw`
            UPDATE jobs
            SET embedding = ${`[${vector.map((v) => v * sign).join(',')}]`}::vector,
                embedding_model = ${model}
            WHERE id = ${id}::uuid`;
        await setVector(near, 1, ai.embeddingModel);
        await setVector(far, -1, ai.embeddingModel);
        await setVector(farIntern, -1, ai.embeddingModel);
        await setVector(otherModel, 1, 'other@768');

        // 60 closer jobs elsewhere: more than ef_search (40) before the filter.
        await prisma.$executeRaw`
          INSERT INTO jobs (id, company_id, created_by, title, description, requirements,
            required_skills, location, work_mode, level, deadline, status,
            published_at, updated_at, embedding, embedding_model)
          SELECT gen_random_uuid(), company_id, created_by, title, description, requirements,
            required_skills, 'Cần Thơ', work_mode, level, deadline, status,
            published_at, updated_at, embedding, embedding_model
          FROM jobs, generate_series(1, 60) WHERE id = ${near}::uuid`;

        const search = async (
          query: Record<string, string | number>,
          token?: string,
        ) => {
          const req = request(http)
            .get('/api/v1/search/jobs')
            .query({ mode: 'semantic', q, ...query });
          if (token) void req.set('Authorization', `Bearer ${token}`);
          const res = await req.expect(200);
          const body = res.body as {
            data: { id: string }[];
            meta: Record<string, unknown>;
          };
          return { ids: body.data.map((job) => job.id), meta: body.meta };
        };

        const ranked = await search({ location }, candidate);
        expect(ranked.meta).toMatchObject({
          mode: 'semantic',
          fallback: false,
          total: 3,
        });
        expect(ranked.ids).toEqual([near, ...[far, farIntern].toSorted()]);

        const interns = await search({ location, level: 'INTERN' }, candidate);
        expect(interns.ids).toEqual([farIntern]);

        const lastPage = await search({ pageSize: 20, page: 4 }, candidate);
        expect(lastPage.meta).toMatchObject({ total: 63 });
        expect(lastPage.ids).toHaveLength(3);

        // Same scan forced through the HNSW index: small tables are read in sequence otherwise.
        const viaIndex = await prisma.$transaction(async (tx) => {
          await tx.$executeRaw`SET LOCAL enable_seqscan = off`;
          await tx.$executeRaw`SET LOCAL enable_bitmapscan = off`;
          await tx.$executeRaw`SET LOCAL enable_sort = off`;
          await tx.$executeRaw`SELECT set_config('hnsw.iterative_scan', 'strict_order', true)`;
          const literal = `[${vector.join(',')}]`;
          const plan = await tx.$queryRaw<Record<string, string>[]>`
            EXPLAIN SELECT id FROM jobs
            WHERE status = 'OPEN' AND deleted_at IS NULL AND hidden_at IS NULL
              AND location = ${location}
            ORDER BY embedding <=> ${literal}::vector, id LIMIT 20`;
          const rows = await tx.$queryRaw<{ id: string }[]>`
            SELECT id FROM jobs
            WHERE status = 'OPEN' AND deleted_at IS NULL AND hidden_at IS NULL
              AND location = ${location}
              AND embedding_model = ${ai.embeddingModel}
            ORDER BY embedding <=> ${literal}::vector, id LIMIT 20`;
          return { plan: JSON.stringify(plan), ids: rows.map((r) => r.id) };
        });
        expect(viaIndex.plan).toContain('jobs_public_embedding_idx');
        expect(viaIndex.ids).toEqual(ranked.ids);

        // 20 different queries an hour per user; repeating one stays free.
        const other = await registerToken('CANDIDATE');
        const modes = await Promise.all(
          Array.from({ length: MAX_SEMANTIC_QUERIES + 5 }, async (_, i) => {
            const res = await search({ location, q: `việc số ${i}` }, other);
            return { i, mode: res.meta['mode'] };
          }),
        );
        const semantic = modes.filter((m) => m.mode === 'semantic');
        expect(semantic).toHaveLength(MAX_SEMANTIC_QUERIES);
        const repeated = await search(
          { location, q: `việc số ${semantic[0]?.i}`, page: 2 },
          other,
        );
        expect(repeated.meta).toMatchObject({ mode: 'semantic' });

        // Guests get keyword results until S7-01 adds their limit.
        const guest = await search({ location });
        expect(guest.meta).toMatchObject({ mode: 'keyword', fallback: true });
      });
    });
  },
);
