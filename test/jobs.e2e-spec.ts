import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { parseDateOnly, todayVn } from '../src/common/date-vn.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { setupApp } from '../src/setup-app.js';

const PASSWORD = 'matkhau123';
const SOME_UUID = '01955555-5555-7555-8555-555555555599';

// Jobs CRUD endpoints (S2-03, JOB-02, JOB-03, api-spec.md section 3.4).
describe.runIf(process.env.HAS_DATABASE && process.env.HAS_REDIS)(
  'Jobs CRUD (e2e)',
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
          email: `jobs-${role.toLowerCase()}-${emailCount}@example.com`,
          password: PASSWORD,
          fullName: 'Người Dùng',
          role,
        })
        .expect(201);
      return (res.body as { accessToken: string }).accessToken;
    }

    async function createRecruiterWithCompany(name = 'Công ty Phần mềm ABC') {
      const token = await registerToken('RECRUITER');
      await request(http)
        .post('/api/v1/me/company')
        .set('Authorization', `Bearer ${token}`)
        .send({ name })
        .expect(201);
      return token;
    }

    const baseJobPayload = () => ({
      title: 'Backend Fresher NodeJS',
      description: 'Xây dựng API REST bằng NestJS và PostgreSQL.',
      requirements: 'Biết TypeScript, SQL cơ bản.',
      requiredSkills: ['NodeJS', 'TypeScript', 'nodejs'],
      niceToHaveSkills: ['Docker', 'docker'],
      location: 'TP. Hồ Chí Minh',
      workMode: 'HYBRID',
      level: 'FRESHER',
      salaryMin: 10_000_000,
      salaryMax: 15_000_000,
      deadline: todayVn(),
    });

    describe('authentication and authorization (AUTH-05)', () => {
      it('returns 401 UNAUTHENTICATED without a token', async () => {
        for (const call of [
          request(http).post('/api/v1/jobs').send(baseJobPayload()),
          request(http)
            .patch(`/api/v1/jobs/${SOME_UUID}`)
            .send({ title: 'Tiêu đề mới' }),
          request(http).get(`/api/v1/me/jobs/${SOME_UUID}`),
        ]) {
          const res = await call.expect(401);
          expect(res.body).toMatchObject({ code: 'UNAUTHENTICATED' });
        }
      });

      it('returns 403 FORBIDDEN for CANDIDATE', async () => {
        const token = await registerToken('CANDIDATE');

        for (const call of [
          request(http)
            .post('/api/v1/jobs')
            .set('Authorization', `Bearer ${token}`)
            .send(baseJobPayload()),
          request(http)
            .patch(`/api/v1/jobs/${SOME_UUID}`)
            .set('Authorization', `Bearer ${token}`)
            .send({ title: 'Tiêu đề mới' }),
          request(http)
            .get(`/api/v1/me/jobs/${SOME_UUID}`)
            .set('Authorization', `Bearer ${token}`),
        ]) {
          const res = await call.expect(403);
          expect(res.body).toMatchObject({ code: 'FORBIDDEN' });
        }
      });
    });

    describe('POST /api/v1/jobs (JOB-02)', () => {
      it('returns 422 COMPANY_REQUIRED when recruiter has not created a company (JOB-01 AC1)', async () => {
        const token = await registerToken('RECRUITER');

        const res = await request(http)
          .post('/api/v1/jobs')
          .set('Authorization', `Bearer ${token}`)
          .send(baseJobPayload())
          .expect(422);
        expect(res.body).toMatchObject({ code: 'COMPANY_REQUIRED' });
      });

      it('creates a DRAFT job with normalized lowercase deduplicated skills', async () => {
        const token = await createRecruiterWithCompany();

        const res = await request(http)
          .post('/api/v1/jobs')
          .set('Authorization', `Bearer ${token}`)
          .send(baseJobPayload())
          .expect(201);

        expect(res.body).toMatchObject({
          title: 'Backend Fresher NodeJS',
          requiredSkills: ['nodejs', 'typescript'],
          niceToHaveSkills: ['docker'],
          currency: 'VND',
          status: 'DRAFT',
          isExpired: false,
          publishedAt: null,
          hiddenAt: null,
          hiddenReason: null,
          applicationCount: 0,
          newApplicationCount: 0,
        });
      });

      it('rejects invalid input (length, skills count/overlap, salary range, past deadline)', async () => {
        const token = await createRecruiterWithCompany();

        // Title too short + empty requiredSkills + negative salary.
        const schemaBad = await request(http)
          .post('/api/v1/jobs')
          .set('Authorization', `Bearer ${token}`)
          .send({
            ...baseJobPayload(),
            title: 'Dev',
            requiredSkills: [],
            salaryMin: -1,
          })
          .expect(400);
        expect(schemaBad.body).toMatchObject({ code: 'VALIDATION_ERROR' });

        // Cross-field: salaryMin > salaryMax, past deadline, skill overlap.
        const invariantBad = await request(http)
          .post('/api/v1/jobs')
          .set('Authorization', `Bearer ${token}`)
          .send({
            ...baseJobPayload(),
            salaryMin: 20_000_000,
            salaryMax: 15_000_000,
            deadline: '2020-01-01',
            niceToHaveSkills: ['NodeJS'],
          })
          .expect(400);
        expect(invariantBad.body).toMatchObject({
          code: 'VALIDATION_ERROR',
          details: expect.arrayContaining([
            expect.objectContaining({ field: 'salaryMax' }),
            expect.objectContaining({ field: 'deadline' }),
            expect.objectContaining({ field: 'niceToHaveSkills' }),
          ]),
        });
      });
    });

    describe('GET /api/v1/me/jobs/:id and PATCH /api/v1/jobs/:id (JOB-03, AUTH-05 AC2)', () => {
      it('reads detail, edits fields with merged validation, and allows editing an expired job', async () => {
        const token = await createRecruiterWithCompany();
        const created = await request(http)
          .post('/api/v1/jobs')
          .set('Authorization', `Bearer ${token}`)
          .send(baseJobPayload())
          .expect(201);
        const jobId = (created.body as { id: string }).id;

        // GET /me/jobs/:id includes scoredApplicationCount.
        const detail = await request(http)
          .get(`/api/v1/me/jobs/${jobId}`)
          .set('Authorization', `Bearer ${token}`)
          .expect(200);
        expect(detail.body).toMatchObject({
          id: jobId,
          scoredApplicationCount: 0,
        });

        // Merged salary validation: salaryMin > existing salaryMax (15M).
        const badSalary = await request(http)
          .patch(`/api/v1/jobs/${jobId}`)
          .set('Authorization', `Bearer ${token}`)
          .send({ salaryMin: 18_000_000 })
          .expect(400);
        expect(badSalary.body).toMatchObject({
          code: 'VALIDATION_ERROR',
          details: [expect.objectContaining({ field: 'salaryMax' })],
        });

        // Merged skill overlap: niceToHaveSkills overlaps existing requiredSkills.
        const badOverlap = await request(http)
          .patch(`/api/v1/jobs/${jobId}`)
          .set('Authorization', `Bearer ${token}`)
          .send({ niceToHaveSkills: ['TYPESCRIPT'] })
          .expect(400);
        expect(badOverlap.body).toMatchObject({
          code: 'VALIDATION_ERROR',
          details: [expect.objectContaining({ field: 'niceToHaveSkills' })],
        });

        // Mark job OPEN and expired in DB; editing title without deadline still succeeds.
        await prisma.job.update({
          where: { id: jobId },
          data: {
            status: 'OPEN',
            publishedAt: new Date(),
            deadline: parseDateOnly('2020-01-01'),
          },
        });

        const updated = await request(http)
          .patch(`/api/v1/jobs/${jobId}`)
          .set('Authorization', `Bearer ${token}`)
          .send({
            title: 'Backend Junior NodeJS',
            salaryMax: null,
          })
          .expect(200);
        expect(updated.body).toMatchObject({
          id: jobId,
          title: 'Backend Junior NodeJS',
          salaryMin: 10_000_000,
          salaryMax: null,
          isExpired: true,
          scoredApplicationCount: 0,
        });
      });

      it('returns 404 JOB_NOT_FOUND for another company or soft-deleted job, and 400 for invalid UUID', async () => {
        const ownerToken = await createRecruiterWithCompany('Công ty Chủ');
        const otherToken = await createRecruiterWithCompany('Công ty Khác');

        const created = await request(http)
          .post('/api/v1/jobs')
          .set('Authorization', `Bearer ${ownerToken}`)
          .send(baseJobPayload())
          .expect(201);
        const jobId = (created.body as { id: string }).id;

        // Another recruiter gets 404 (AUTH-05 AC2).
        const otherGet = await request(http)
          .get(`/api/v1/me/jobs/${jobId}`)
          .set('Authorization', `Bearer ${otherToken}`)
          .expect(404);
        expect(otherGet.body).toMatchObject({ code: 'JOB_NOT_FOUND' });

        const otherPatch = await request(http)
          .patch(`/api/v1/jobs/${jobId}`)
          .set('Authorization', `Bearer ${otherToken}`)
          .send({ title: 'Sửa trộm' })
          .expect(404);
        expect(otherPatch.body).toMatchObject({ code: 'JOB_NOT_FOUND' });

        // Soft-deleted job returns 404 even to its owner.
        await prisma.job.update({
          where: { id: jobId },
          data: { deletedAt: new Date() },
        });
        const deletedGet = await request(http)
          .get(`/api/v1/me/jobs/${jobId}`)
          .set('Authorization', `Bearer ${ownerToken}`)
          .expect(404);
        expect(deletedGet.body).toMatchObject({ code: 'JOB_NOT_FOUND' });

        // Invalid UUID path param returns 400 VALIDATION_ERROR.
        const badId = await request(http)
          .get('/api/v1/me/jobs/not-a-uuid')
          .set('Authorization', `Bearer ${ownerToken}`)
          .expect(400);
        expect(badId.body).toMatchObject({ code: 'VALIDATION_ERROR' });
      });
    });
  },
);
