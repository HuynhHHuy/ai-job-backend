import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { parseDateOnly, todayVn } from '../src/common/date-vn.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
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
  },
);
