import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { setupApp } from '../src/setup-app.js';

const PASSWORD = 'matkhau123';
const VALID_PDF = Buffer.from('%PDF-1.7\n1 0 obj\n<<>>\nendobj\n%%EOF\n');

// Applications apply, list, withdraw, and CV hide / Job delete guards (S3-04, APP-01..03).
describe.runIf(
  process.env.HAS_DATABASE && process.env.HAS_REDIS && process.env.HAS_STORAGE,
)('Applications (e2e)', () => {
  let app: NestExpressApplication<App>;
  let http: App;
  let prisma: PrismaService;
  let seq = 0;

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

  async function register(role: 'CANDIDATE' | 'RECRUITER') {
    seq += 1;
    const res = await request(http)
      .post('/api/v1/auth/register')
      .send({
        email: `apps-${role.toLowerCase()}-${seq}@example.com`,
        password: PASSWORD,
        fullName: `${role} ${seq}`,
        role,
      })
      .expect(201);
    return res.body.accessToken as string;
  }

  async function createPublishedJob(recruiterToken: string) {
    await request(http)
      .post('/api/v1/me/company')
      .set('Authorization', `Bearer ${recruiterToken}`)
      .send({ name: `Apps Co ${seq}` })
      .expect(201);

    const created = await request(http)
      .post('/api/v1/jobs')
      .set('Authorization', `Bearer ${recruiterToken}`)
      .send({
        title: 'Backend Engineer',
        description: 'Build reliable APIs',
        requirements: 'NodeJS, Postgres',
        requiredSkills: ['nodejs'],
        location: 'Hồ Chí Minh',
        workMode: 'HYBRID',
        level: 'MIDDLE',
        deadline: '2099-12-31',
      })
      .expect(201);

    await request(http)
      .post(`/api/v1/jobs/${created.body.id}/publish`)
      .set('Authorization', `Bearer ${recruiterToken}`)
      .expect(200);

    return created.body.id as string;
  }

  async function uploadCv(candidateToken: string) {
    const res = await request(http)
      .post('/api/v1/cvs')
      .set('Authorization', `Bearer ${candidateToken}`)
      .attach('file', VALID_PDF, {
        filename: 'candidate.pdf',
        contentType: 'application/pdf',
      })
      .expect(201);
    return res.body.id as string;
  }

  it('submits, lists, withdraws, blocks re-apply, hides used CV, and blocks job delete', async () => {
    const recruiterToken = await register('RECRUITER');
    const candidateToken = await register('CANDIDATE');
    const jobId = await createPublishedJob(recruiterToken);
    const cvId = await uploadCv(candidateToken);

    // 1. Submit application
    const submitRes = await request(http)
      .post(`/api/v1/jobs/${jobId}/applications`)
      .set('Authorization', `Bearer ${candidateToken}`)
      .send({ cvId, coverLetter: 'Xin ứng tuyển vị trí này' })
      .expect(201);

    const appId = submitRes.body.id as string;
    expect(submitRes.body.status).toBe('SUBMITTED');
    expect(submitRes.body.fit).toBeNull();
    expect(submitRes.body.matchScore).toBeUndefined();

    // 2. Duplicate submit -> 409 ALREADY_APPLIED
    const dupRes = await request(http)
      .post(`/api/v1/jobs/${jobId}/applications`)
      .set('Authorization', `Bearer ${candidateToken}`)
      .send({ cvId })
      .expect(409);
    expect(dupRes.body.code).toBe('ALREADY_APPLIED');

    // 3. Public job detail reflects viewerHasApplied = true for this candidate
    const jobDetail = await request(http)
      .get(`/api/v1/jobs/${jobId}`)
      .set('Authorization', `Bearer ${candidateToken}`)
      .expect(200);
    expect(jobDetail.body.viewerHasApplied).toBe(true);

    // 4. List my applications
    const listRes = await request(http)
      .get('/api/v1/me/applications?status=SUBMITTED')
      .set('Authorization', `Bearer ${candidateToken}`)
      .expect(200);
    expect(listRes.body.meta.total).toBe(1);
    expect(listRes.body.data[0].id).toBe(appId);

    // 4b. Recruiter GET /me/jobs reflects applicationCount=1 and newApplicationCount=1 (JOB-04)
    const myJobsRes = await request(http)
      .get('/api/v1/me/jobs?status=OPEN')
      .set('Authorization', `Bearer ${recruiterToken}`)
      .expect(200);
    expect(myJobsRes.body.meta.total).toBe(1);
    expect(myJobsRes.body.data[0].applicationCount).toBe(1);
    expect(myJobsRes.body.data[0].newApplicationCount).toBe(1);

    // 5. Deleting a job that has applications is rejected (JOB-03 AC3)
    const delJob = await request(http)
      .delete(`/api/v1/jobs/${jobId}`)
      .set('Authorization', `Bearer ${recruiterToken}`)
      .expect(422);
    expect(delJob.body.code).toBe('JOB_HAS_APPLICATIONS');

    // 6. Deleting a CV referenced by an application hides it instead of deleting (BR-07)
    await request(http)
      .delete(`/api/v1/cvs/${cvId}`)
      .set('Authorization', `Bearer ${candidateToken}`)
      .expect(204);
    const hiddenCv = await prisma.cv.findUnique({ where: { id: cvId } });
    expect(hiddenCv?.hiddenAt).not.toBeNull();
    expect(hiddenCv?.isDefault).toBe(false);

    // 7. Withdraw application -> 200 WITHDRAWN + history recorded
    const withdrawRes = await request(http)
      .post(`/api/v1/applications/${appId}/withdraw`)
      .set('Authorization', `Bearer ${candidateToken}`)
      .expect(200);
    expect(withdrawRes.body.status).toBe('WITHDRAWN');

    const history = await prisma.applicationStatusHistory.findMany({
      where: { applicationId: appId },
      orderBy: { changedAt: 'asc' },
    });
    expect(history.map((h) => [h.fromStatus, h.toStatus])).toEqual([
      [null, 'SUBMITTED'],
      ['SUBMITTED', 'WITHDRAWN'],
    ]);

    // 7b. After withdraw: total stays 1 while SUBMITTED (newApplicationCount) drops to 0
    const myJobsAfterWithdraw = await request(http)
      .get('/api/v1/me/jobs?status=OPEN')
      .set('Authorization', `Bearer ${recruiterToken}`)
      .expect(200);
    expect(myJobsAfterWithdraw.body.data[0].applicationCount).toBe(1);
    expect(myJobsAfterWithdraw.body.data[0].newApplicationCount).toBe(0);

    // 8. Second withdraw -> 422 INVALID_STATUS_TRANSITION
    const secondWithdraw = await request(http)
      .post(`/api/v1/applications/${appId}/withdraw`)
      .set('Authorization', `Bearer ${candidateToken}`)
      .expect(422);
    expect(secondWithdraw.body.code).toBe('INVALID_STATUS_TRANSITION');
    expect(secondWithdraw.body.meta.currentStatus).toBe('WITHDRAWN');
  });
});
