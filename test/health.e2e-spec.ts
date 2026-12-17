import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { setupApp } from '../src/setup-app.js';

describe('Health (e2e)', () => {
  let app: NestExpressApplication<App>;
  let http: App;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication<NestExpressApplication<App>>({
      bufferLogs: true,
    });
    setupApp(app);
    await app.init();
    http = app.getHttpServer();
  });

  afterAll(async () => {
    await app.close();
  });

  it('GET /health answers 200 { status: ok } whatever the dependencies', async () => {
    const res = await request(http)
      .get('/health')
      .expect(200, { status: 'ok' });
    expect(res.headers['x-request-id']).toBeDefined();
  });

  it('serves health checks outside the /api/v1 prefix', async () => {
    await request(http).get('/api/v1/health').expect(404);
    await request(http).get('/api/v1/health/ready').expect(404);
  });

  it.runIf(
    process.env.HAS_DATABASE &&
      process.env.HAS_REDIS &&
      process.env.HAS_STORAGE,
  )(
    'GET /health/ready answers 200 with the database, Redis, and storage up',
    async () => {
      const res = await request(http).get('/health/ready').expect(200);
      expect(res.body).toMatchObject({
        status: 'ok',
        info: {
          database: { status: 'up' },
          redis: { status: 'up' },
          storage: { status: 'up' },
        },
      });
    },
  );

  it.skipIf(process.env.HAS_DATABASE)(
    'GET /health/ready answers 503 in the terminus format without a database',
    async () => {
      const res = await request(http).get('/health/ready').expect(503);
      expect(res.body).toMatchObject({
        status: 'error',
        error: { database: { status: 'down' } },
      });
      expect(res.body.code).toBeUndefined(); // not the error format of 1.5
    },
  );
});
