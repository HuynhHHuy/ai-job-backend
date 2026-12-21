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

  it('supports recruiter ranking, detail, open, status transitions, bulk-reject, and candidate fit feedback (S5-04..S5-07)', async () => {
    const recruiterToken = await register('RECRUITER');
    const candidate1Token = await register('CANDIDATE');
    const candidate2Token = await register('CANDIDATE');
    const jobId = await createPublishedJob(recruiterToken);
    const cv1Id = await uploadCv(candidate1Token);
    const cv2Id = await uploadCv(candidate2Token);

    const app1Res = await request(http)
      .post(`/api/v1/jobs/${jobId}/applications`)
      .set('Authorization', `Bearer ${candidate1Token}`)
      .send({ cvId: cv1Id })
      .expect(201);
    const app2Res = await request(http)
      .post(`/api/v1/jobs/${jobId}/applications`)
      .set('Authorization', `Bearer ${candidate2Token}`)
      .send({ cvId: cv2Id })
      .expect(201);

    const app1Id = app1Res.body.id as string;
    const app2Id = app2Res.body.id as string;

    // Simulate AI scoring completed on app1 (score 72 -> MEDIUM) while app2 remains PENDING
    await prisma.application.update({
      where: { id: app1Id },
      data: {
        aiStatus: 'DONE',
        matchScore: 72,
        matchResult: {
          subScores: { skills: 70, experience: 75, education: 70, level: 72 },
          strengths: ['Kinh nghiệm Node.js tốt'],
          gaps: ['Thiếu Docker'],
          matchedSkills: ['nodejs'],
          missingRequiredSkills: ['docker'],
          missingNiceToHaveSkills: ['redis'],
          summary: 'Ứng viên phù hợp mức khá',
          promptVersion: 'match-v1',
          jobContentHash: 'stale-hash',
        },
      },
    });

    // 1. Recruiter list: scored app1 ranks before unscored app2; minScore excludes unscored
    const listAll = await request(http)
      .get(`/api/v1/jobs/${jobId}/applications`)
      .set('Authorization', `Bearer ${recruiterToken}`)
      .expect(200);
    expect(listAll.body.data.map((a: { id: string }) => a.id)).toEqual([
      app1Id,
      app2Id,
    ]);

    const listFiltered = await request(http)
      .get(`/api/v1/jobs/${jobId}/applications?minScore=50&maxScore=80`)
      .set('Authorization', `Bearer ${recruiterToken}`)
      .expect(200);
    expect(listFiltered.body.meta.total).toBe(1);
    expect(listFiltered.body.data[0].id).toBe(app1Id);

    // 2. GET detail is read-only (status stays SUBMITTED)
    const detailBefore = await request(http)
      .get(`/api/v1/applications/${app1Id}`)
      .set('Authorization', `Bearer ${recruiterToken}`)
      .expect(200);
    expect(detailBefore.body.status).toBe('SUBMITTED');
    expect(detailBefore.body.match.score).toBe(72);
    expect(detailBefore.body.match.isStale).toBe(true);
    expect(detailBefore.body.allowedTransitions).toEqual(['REJECTED']);

    // 3. POST open transitions SUBMITTED -> REVIEWING idempotently
    const opened = await request(http)
      .post(`/api/v1/applications/${app1Id}/open`)
      .set('Authorization', `Bearer ${recruiterToken}`)
      .expect(200);
    expect(opened.body.status).toBe('REVIEWING');

    // 4. PATCH status REVIEWING -> SHORTLISTED, and verify invalid SUBMITTED -> HIRED jump -> 422
    const shortlisted = await request(http)
      .patch(`/api/v1/applications/${app1Id}/status`)
      .set('Authorization', `Bearer ${recruiterToken}`)
      .send({ status: 'SHORTLISTED' })
      .expect(200);
    expect(shortlisted.body.status).toBe('SHORTLISTED');

    const invalidJump = await request(http)
      .patch(`/api/v1/applications/${app2Id}/status`)
      .set('Authorization', `Bearer ${recruiterToken}`)
      .send({ status: 'HIRED' })
      .expect(422);
    expect(invalidJump.body.code).toBe('INVALID_STATUS_TRANSITION');
    expect(invalidJump.body.meta.currentStatus).toBe('SUBMITTED');

    // 5. Bulk-reject app1 & app2 + unknown UUID
    const unknownId = '01955555-5555-7555-8555-555555555599';
    const bulkRes = await request(http)
      .post(`/api/v1/jobs/${jobId}/applications/bulk-reject`)
      .set('Authorization', `Bearer ${recruiterToken}`)
      .send({ applicationIds: [app1Id, app2Id, unknownId] })
      .expect(200);
    expect(bulkRes.body.rejected).toEqual([app1Id, app2Id]);
    expect(bulkRes.body.skipped).toEqual([
      { id: unknownId, reason: 'NOT_IN_JOB', status: null },
    ]);

    // 6. Candidate 1 GET /me/applications sees fit MEDIUM + missing skills, never raw score/aiStatus
    const cand1Apps = await request(http)
      .get('/api/v1/me/applications')
      .set('Authorization', `Bearer ${candidate1Token}`)
      .expect(200);
    const c1App = cand1Apps.body.data[0];
    expect(c1App.status).toBe('REJECTED');
    expect(c1App.fit).toEqual({
      level: 'MEDIUM',
      missingRequiredSkills: ['docker'],
      missingNiceToHaveSkills: ['redis'],
    });
    expect(c1App.matchScore).toBeUndefined();
    expect(c1App.aiStatus).toBeUndefined();
    expect(c1App.summary).toBeUndefined();

    // Candidate 2 was unscored when rejected -> fit is null
    const cand2Apps = await request(http)
      .get('/api/v1/me/applications')
      .set('Authorization', `Bearer ${candidate2Token}`)
      .expect(200);
    expect(cand2Apps.body.data[0].status).toBe('REJECTED');
    expect(cand2Apps.body.data[0].fit).toBeNull();
  });
});
