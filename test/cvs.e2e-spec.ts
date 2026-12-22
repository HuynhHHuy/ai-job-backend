import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { MAX_CV_BYTES } from '../src/cvs/cv.schemas.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { setupApp } from '../src/setup-app.js';

const PASSWORD = 'matkhau123';
const SOME_UUID = '01955555-5555-7555-8555-555555555599';
const VALID_PDF = Buffer.from('%PDF-1.7\n1 0 obj\n<<>>\nendobj\n%%EOF\n');

// CV upload and default selection (S3-02, CV-01, OQ-22, api-spec.md section 3.6).
describe.runIf(
  process.env.HAS_DATABASE && process.env.HAS_REDIS && process.env.HAS_STORAGE,
)('CVs upload and default (e2e)', () => {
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
        email: `cvs-${role.toLowerCase()}-${emailCount}@example.com`,
        password: PASSWORD,
        fullName: 'Người Dùng',
        role,
      })
      .expect(201);
    return (res.body as { accessToken: string }).accessToken;
  }

  describe('authentication and authorization (AUTH-05)', () => {
    it('returns 401 UNAUTHENTICATED without a token', async () => {
      const postRes = await request(http)
        .post('/api/v1/cvs')
        .attach('file', VALID_PDF, 'cv.pdf')
        .expect(401);
      expect(postRes.body).toMatchObject({ code: 'UNAUTHENTICATED' });

      const patchRes = await request(http)
        .patch(`/api/v1/cvs/${SOME_UUID}`)
        .send({ isDefault: true })
        .expect(401);
      expect(patchRes.body).toMatchObject({ code: 'UNAUTHENTICATED' });
    });

    it('returns 403 FORBIDDEN for RECRUITER', async () => {
      const token = await registerToken('RECRUITER');

      const postRes = await request(http)
        .post('/api/v1/cvs')
        .set('Authorization', `Bearer ${token}`)
        .attach('file', VALID_PDF, 'cv.pdf')
        .expect(403);
      expect(postRes.body).toMatchObject({ code: 'FORBIDDEN' });

      const patchRes = await request(http)
        .patch(`/api/v1/cvs/${SOME_UUID}`)
        .set('Authorization', `Bearer ${token}`)
        .send({ isDefault: true })
        .expect(403);
      expect(patchRes.body).toMatchObject({ code: 'FORBIDDEN' });
    });
  });

  describe('POST /api/v1/cvs and PATCH /api/v1/cvs/:id (CV-01, OQ-22)', () => {
    it('rejects non-PDF magic bytes (400), > 5 MB file (413), and missing file (400)', async () => {
      const token = await registerToken('CANDIDATE');

      const fakePdf = await request(http)
        .post('/api/v1/cvs')
        .set('Authorization', `Bearer ${token}`)
        .attach('file', Buffer.from('NOT A PDF'), 'fake.pdf')
        .expect(400);
      expect(fakePdf.body).toMatchObject({ code: 'INVALID_FILE_TYPE' });

      const oversized = Buffer.concat([
        Buffer.from('%PDF-1.7\n'),
        Buffer.alloc(MAX_CV_BYTES),
      ]);
      const tooBig = await request(http)
        .post('/api/v1/cvs')
        .set('Authorization', `Bearer ${token}`)
        .attach('file', oversized, 'huge.pdf')
        .expect(413);
      expect(tooBig.body).toMatchObject({ code: 'FILE_TOO_LARGE' });

      const missing = await request(http)
        .post('/api/v1/cvs')
        .set('Authorization', `Bearer ${token}`)
        .expect(400);
      expect(missing.body).toMatchObject({ code: 'VALIDATION_ERROR' });
    });

    it('keeps a Vietnamese file name (CV-01)', async () => {
      const token = await registerToken('CANDIDATE');
      const fileName = 'Hồ sơ Nguyễn Văn.pdf';

      const res = await request(http)
        .post('/api/v1/cvs')
        .set('Authorization', `Bearer ${token}`)
        .attach('file', VALID_PDF, fileName)
        .expect(201);
      expect(res.body).toMatchObject({ fileName });
    });

    it('marks first CV as default, enforces 5-CV limit, switches default, and isolates candidates', async () => {
      const candidateA = await registerToken('CANDIDATE');
      const candidateB = await registerToken('CANDIDATE');

      // First CV automatically becomes default (OQ-22).
      const first = await request(http)
        .post('/api/v1/cvs')
        .set('Authorization', `Bearer ${candidateA}`)
        .attach('file', VALID_PDF, 'CV_1.pdf')
        .expect(201);
      expect(first.body).toMatchObject({
        fileName: 'CV_1.pdf',
        fileSize: VALID_PDF.length,
        isDefault: true,
        aiStatus: 'PENDING',
        aiError: null,
        canReparse: false,
      });
      expect(first.body).not.toHaveProperty('fileKey');
      const firstId = (first.body as { id: string }).id;

      // Upload 4 more CVs (total 5); subsequent ones are not default.
      let secondId = '';
      for (let i = 2; i <= 5; i += 1) {
        const res = await request(http)
          .post('/api/v1/cvs')
          .set('Authorization', `Bearer ${candidateA}`)
          .attach('file', VALID_PDF, `CV_${i}.pdf`)
          .expect(201);
        expect(res.body).toMatchObject({ isDefault: false });
        if (i === 2) {
          secondId = (res.body as { id: string }).id;
        }
      }

      // 6th active CV is rejected with 422 CV_LIMIT_REACHED (CV-01 AC2).
      const sixth = await request(http)
        .post('/api/v1/cvs')
        .set('Authorization', `Bearer ${candidateA}`)
        .attach('file', VALID_PDF, 'CV_6.pdf')
        .expect(422);
      expect(sixth.body).toMatchObject({ code: 'CV_LIMIT_REACHED' });

      // Switch default to 2nd CV via PATCH /cvs/:id.
      const switched = await request(http)
        .patch(`/api/v1/cvs/${secondId}`)
        .set('Authorization', `Bearer ${candidateA}`)
        .send({ isDefault: true })
        .expect(200);
      expect(switched.body).toMatchObject({ id: secondId, isDefault: true });

      const firstRow = await prisma.cv.findUniqueOrThrow({
        where: { id: firstId },
      });
      expect(firstRow.isDefault).toBe(false);

      // Candidate B cannot set Candidate A's CV as default -> 404 CV_NOT_FOUND.
      const other = await request(http)
        .patch(`/api/v1/cvs/${secondId}`)
        .set('Authorization', `Bearer ${candidateB}`)
        .send({ isDefault: true })
        .expect(404);
      expect(other.body).toMatchObject({ code: 'CV_NOT_FOUND' });

      // Body { isDefault: false } is rejected by schema.
      const badBody = await request(http)
        .patch(`/api/v1/cvs/${secondId}`)
        .set('Authorization', `Bearer ${candidateA}`)
        .send({ isDefault: false })
        .expect(400);
      expect(badBody.body).toMatchObject({ code: 'VALIDATION_ERROR' });

      // GET /cvs lists default first (CV-02).
      const list = await request(http)
        .get('/api/v1/cvs')
        .set('Authorization', `Bearer ${candidateA}`)
        .expect(200);
      const listedIds = (list.body as { data: { id: string }[] }).data.map(
        (c) => c.id,
      );
      expect(listedIds).toHaveLength(5);
      expect(listedIds[0]).toBe(secondId);

      // GET /cvs/:id and GET /cvs/:id/download-url.
      const detail = await request(http)
        .get(`/api/v1/cvs/${secondId}`)
        .set('Authorization', `Bearer ${candidateA}`)
        .expect(200);
      expect(detail.body).toMatchObject({ id: secondId, parsed: null });

      const dl = await request(http)
        .get(`/api/v1/cvs/${secondId}/download-url`)
        .set('Authorization', `Bearer ${candidateA}`)
        .expect(200);
      expect((dl.body as { url: string }).url).toContain('X-Amz-Signature=');

      // Candidate B gets 404 on detail/download/delete.
      await request(http)
        .get(`/api/v1/cvs/${secondId}`)
        .set('Authorization', `Bearer ${candidateB}`)
        .expect(404);
      await request(http)
        .delete(`/api/v1/cvs/${secondId}`)
        .set('Authorization', `Bearer ${candidateB}`)
        .expect(404);

      // DELETE unused CV removes row & file (204), then 404 on repeat.
      await request(http)
        .delete(`/api/v1/cvs/${secondId}`)
        .set('Authorization', `Bearer ${candidateA}`)
        .expect(204);
      await request(http)
        .get(`/api/v1/cvs/${secondId}`)
        .set('Authorization', `Bearer ${candidateA}`)
        .expect(404);
    });
  });
});
