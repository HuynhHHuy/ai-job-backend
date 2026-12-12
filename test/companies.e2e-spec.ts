import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { setupApp } from '../src/setup-app.js';

const PASSWORD = 'matkhau123';

// Companies endpoints (S2-02, JOB-01, BR-02, api-spec.md section 3.3).
describe.runIf(process.env.HAS_DATABASE && process.env.HAS_REDIS)(
  'Companies (e2e)',
  () => {
    let app: NestExpressApplication<App>;
    let http: App;
    let emailCount = 0;

    beforeAll(async () => {
      const moduleRef = await Test.createTestingModule({
        imports: [AppModule],
      }).compile();

      app = moduleRef.createNestApplication<NestExpressApplication<App>>();
      setupApp(app);
      await app.init();
      http = app.getHttpServer();
    });

    afterAll(async () => {
      await app.close();
    });

    async function registerToken(role: 'CANDIDATE' | 'RECRUITER') {
      emailCount += 1;
      const res = await request(http)
        .post('/api/v1/auth/register')
        .send({
          email: `company-${role.toLowerCase()}-${emailCount}@example.com`,
          password: PASSWORD,
          fullName: 'Người Dùng',
          role,
        })
        .expect(201);
      return (res.body as { accessToken: string }).accessToken;
    }

    describe('authentication and authorization (AUTH-05)', () => {
      it('returns 401 UNAUTHENTICATED without a token', async () => {
        for (const call of [
          request(http).get('/api/v1/me/company'),
          request(http).post('/api/v1/me/company').send({ name: 'Công ty A' }),
          request(http).patch('/api/v1/me/company').send({ name: 'Công ty A' }),
        ]) {
          const res = await call.expect(401);
          expect(res.body).toMatchObject({ code: 'UNAUTHENTICATED' });
        }
      });

      it('returns 403 FORBIDDEN for CANDIDATE', async () => {
        const token = await registerToken('CANDIDATE');

        for (const call of [
          request(http)
            .get('/api/v1/me/company')
            .set('Authorization', `Bearer ${token}`),
          request(http)
            .post('/api/v1/me/company')
            .set('Authorization', `Bearer ${token}`)
            .send({ name: 'Công ty A' }),
          request(http)
            .patch('/api/v1/me/company')
            .set('Authorization', `Bearer ${token}`)
            .send({ name: 'Công ty A' }),
        ]) {
          const res = await call.expect(403);
          expect(res.body).toMatchObject({ code: 'FORBIDDEN' });
        }
      });
    });

    describe('GET / POST / PATCH /api/v1/me/company (JOB-01, BR-02)', () => {
      it('returns 404 COMPANY_NOT_FOUND before creation, then creates, reads, and updates', async () => {
        const token = await registerToken('RECRUITER');

        // Before creating a company.
        const missingGet = await request(http)
          .get('/api/v1/me/company')
          .set('Authorization', `Bearer ${token}`)
          .expect(404);
        expect(missingGet.body).toMatchObject({ code: 'COMPANY_NOT_FOUND' });

        const missingPatch = await request(http)
          .patch('/api/v1/me/company')
          .set('Authorization', `Bearer ${token}`)
          .send({ name: 'Chưa có' })
          .expect(404);
        expect(missingPatch.body).toMatchObject({ code: 'COMPANY_NOT_FOUND' });

        // Create company.
        const created = await request(http)
          .post('/api/v1/me/company')
          .set('Authorization', `Bearer ${token}`)
          .send({
            name: '  Công ty Phần mềm ABC  ',
            description: 'Phát triển nền tảng web',
            website: 'https://abc.example.com',
            address: 'Quận 1, TP. Hồ Chí Minh',
            size: 'S_11_50',
          })
          .expect(201);

        expect(created.body).toMatchObject({
          name: 'Công ty Phần mềm ABC',
          description: 'Phát triển nền tảng web',
          website: 'https://abc.example.com',
          address: 'Quận 1, TP. Hồ Chí Minh',
          size: 'S_11_50',
        });
        expect(created.body).not.toHaveProperty('ownerId');
        const createdId = (created.body as { id: string }).id;

        // Second creation is blocked by BR-02.
        const duplicate = await request(http)
          .post('/api/v1/me/company')
          .set('Authorization', `Bearer ${token}`)
          .send({ name: 'Công ty thứ hai' })
          .expect(409);
        expect(duplicate.body).toMatchObject({
          code: 'COMPANY_ALREADY_EXISTS',
        });

        // Read back.
        const fetched = await request(http)
          .get('/api/v1/me/company')
          .set('Authorization', `Bearer ${token}`)
          .expect(200);
        expect(fetched.body).toMatchObject({
          id: createdId,
          name: 'Công ty Phần mềm ABC',
        });

        // Partial update + clearing optional fields with null.
        const updated = await request(http)
          .patch('/api/v1/me/company')
          .set('Authorization', `Bearer ${token}`)
          .send({
            name: 'ABC Tech',
            website: null,
            size: 'S_51_200',
          })
          .expect(200);
        expect(updated.body).toMatchObject({
          id: createdId,
          name: 'ABC Tech',
          description: 'Phát triển nền tảng web',
          website: null,
          address: 'Quận 1, TP. Hồ Chí Minh',
          size: 'S_51_200',
        });
      });

      it('isolates companies between recruiters', async () => {
        const recruiterA = await registerToken('RECRUITER');
        const recruiterB = await registerToken('RECRUITER');

        await request(http)
          .post('/api/v1/me/company')
          .set('Authorization', `Bearer ${recruiterA}`)
          .send({ name: 'Công ty A' })
          .expect(201);

        const res = await request(http)
          .get('/api/v1/me/company')
          .set('Authorization', `Bearer ${recruiterB}`)
          .expect(404);
        expect(res.body).toMatchObject({ code: 'COMPANY_NOT_FOUND' });
      });

      it('validates input fields (OQ-21, strictObject, http/https website)', async () => {
        const token = await registerToken('RECRUITER');

        // Name too short.
        const shortName = await request(http)
          .post('/api/v1/me/company')
          .set('Authorization', `Bearer ${token}`)
          .send({ name: 'A' })
          .expect(400);
        expect(shortName.body).toMatchObject({ code: 'VALIDATION_ERROR' });

        // Non-http(s) website URL rejected.
        const badWebsite = await request(http)
          .post('/api/v1/me/company')
          .set('Authorization', `Bearer ${token}`)
          .send({ name: 'Công ty Hợp Lệ', website: 'javascript:alert(1)' })
          .expect(400);
        expect(badWebsite.body).toMatchObject({ code: 'VALIDATION_ERROR' });

        // Unknown fields rejected by strictObject.
        const extraField = await request(http)
          .post('/api/v1/me/company')
          .set('Authorization', `Bearer ${token}`)
          .send({ name: 'Công ty Hợp Lệ', ownerId: 'injected' })
          .expect(400);
        expect(extraField.body).toMatchObject({ code: 'VALIDATION_ERROR' });
      });
    });
  },
);
