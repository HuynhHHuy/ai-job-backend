import { Body, Controller, Get, HttpStatus, Param, Post } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { z } from 'zod';
import { AppModule } from '../src/app.module.js';
import { Public } from '../src/auth/decorators/public.decorator.js';
import { AppError } from '../src/common/errors/app-error.js';
import { setupApp } from '../src/setup-app.js';

const ULID = /^[0-9A-HJKMNP-TV-Z]{26}$/;

const createProbeSchema = z.strictObject({
  title: z.string().trim().min(3),
  skills: z.array(z.string()).max(2),
});
type CreateProbe = z.infer<typeof createProbeSchema>;

/** Routes that exist only in this test, to exercise the app-wide setup. */
@Public()
@Controller('probe')
class ProbeController {
  @Post()
  create(@Body({ schema: createProbeSchema }) body: CreateProbe) {
    return body;
  }

  @Get('business-error')
  businessError() {
    throw new AppError(
      HttpStatus.UNPROCESSABLE_ENTITY,
      'INVALID_STATUS_TRANSITION',
      'Không thể chuyển trạng thái',
      {
        meta: { currentStatus: 'CLOSED' },
      },
    );
  }

  @Get('crash')
  crash() {
    throw new Error('SELECT secret FROM users');
  }

  @Get(':id')
  findOne(@Param('id', { schema: z.uuid() }) id: string) {
    return { id };
  }
}

describe('App setup (e2e)', () => {
  let app: NestExpressApplication<App>;
  let http: App;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
      controllers: [ProbeController],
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

  describe('prefix /api/v1', () => {
    it('serves routes under the prefix', async () => {
      const id = '0193a5c2-7f1e-7c3a-9d2b-4e5f6a7b8c9d';
      await request(http).get(`/api/v1/probe/${id}`).expect(200, { id });
    });

    it('does not serve them without it', async () => {
      await request(http)
        .get('/probe/0193a5c2-7f1e-7c3a-9d2b-4e5f6a7b8c9d')
        .expect(404);
    });
  });

  describe('x-request-id', () => {
    it('generates a ULID and returns it in the header and the error body', async () => {
      const res = await request(http).get('/api/v1/nope').expect(404);
      expect(res.headers['x-request-id']).toMatch(ULID);
      expect(res.body.requestId).toBe(res.headers['x-request-id']);
    });

    it('reuses a well-formed incoming id', async () => {
      const res = await request(http)
        .get('/api/v1/nope')
        .set('x-request-id', 'trace-1.a_b')
        .expect(404);
      expect(res.headers['x-request-id']).toBe('trace-1.a_b');
      expect(res.body.requestId).toBe('trace-1.a_b');
    });

    it('replaces a malformed incoming id', async () => {
      const res = await request(http)
        .get('/api/v1/nope')
        .set('x-request-id', 'bad id!')
        .expect(404);
      expect(res.headers['x-request-id']).toMatch(ULID);
    });

    it('is set on responses outside the prefix and on successful ones', async () => {
      const outside = await request(http).get('/unknown').expect(404);
      expect(outside.headers['x-request-id']).toMatch(ULID);
      const ok = await request(http)
        .get('/api/v1/probe/0193a5c2-7f1e-7c3a-9d2b-4e5f6a7b8c9d')
        .expect(200);
      expect(ok.headers['x-request-id']).toMatch(ULID);
    });
  });

  describe('error body (api-spec.md section 1.5)', () => {
    it('answers an unknown route with NOT_FOUND', async () => {
      const res = await request(http).get('/api/v1/nope').expect(404);
      expect(res.body).toEqual({
        statusCode: 404,
        code: 'NOT_FOUND',
        message: expect.any(String),
        details: [],
        requestId: expect.any(String),
      });
    });

    it('answers an invalid body with VALIDATION_ERROR and one detail per field', async () => {
      const res = await request(http)
        .post('/api/v1/probe')
        .send({ title: ' ab ', skills: ['a', 'b', 'c'], extra: 1 })
        .expect(400);
      expect(res.body.code).toBe('VALIDATION_ERROR');
      expect(
        res.body.details.map((d: { field: string }) => d.field).sort(),
      ).toEqual(['', 'skills', 'title']);
    });

    it('trims strings before validating and returns the parsed body', async () => {
      await request(http)
        .post('/api/v1/probe')
        .send({ title: '  Backend ', skills: [] })
        .expect(201, {
          title: 'Backend',
          skills: [],
        });
    });

    it('names the path parameter in details', async () => {
      const res = await request(http)
        .get('/api/v1/probe/not-a-uuid')
        .expect(400);
      expect(res.body.details).toEqual([
        { field: 'id', message: expect.any(String) },
      ]);
    });

    it('answers malformed JSON with VALIDATION_ERROR', async () => {
      const res = await request(http)
        .post('/api/v1/probe')
        .set('content-type', 'application/json')
        .send('{bad')
        .expect(400);
      expect(res.body).toMatchObject({ code: 'VALIDATION_ERROR', details: [] });
      expect(res.body.requestId).toBe(res.headers['x-request-id']);
    });

    it('answers a JSON body over 1 MB with PAYLOAD_TOO_LARGE', async () => {
      const res = await request(http)
        .post('/api/v1/probe')
        .set('content-type', 'application/json')
        .send(JSON.stringify({ title: 'x'.repeat(1024 * 1024) }))
        .expect(413);
      expect(res.body.code).toBe('PAYLOAD_TOO_LARGE');
    });

    it('passes code and meta of a business error through', async () => {
      const res = await request(http)
        .get('/api/v1/probe/business-error')
        .expect(422);
      expect(res.body).toEqual({
        statusCode: 422,
        code: 'INVALID_STATUS_TRANSITION',
        message: 'Không thể chuyển trạng thái',
        details: [],
        requestId: res.headers['x-request-id'],
        meta: { currentStatus: 'CLOSED' },
      });
    });

    it('hides unexpected errors behind INTERNAL_ERROR', async () => {
      const res = await request(http).get('/api/v1/probe/crash').expect(500);
      expect(res.body).toMatchObject({
        statusCode: 500,
        code: 'INTERNAL_ERROR',
        details: [],
      });
      expect(JSON.stringify(res.body)).not.toContain('SELECT');
    });
  });

  describe('Swagger', () => {
    it('serves the UI at /api/docs', async () => {
      await request(http).get('/api/docs').expect(200);
    });

    it('documents request schemas from the Zod schemas used for validation', async () => {
      const res = await request(http).get('/api/docs-json').expect(200);
      const post = res.body.paths['/api/v1/probe'].post;
      const ref: string | undefined =
        post.requestBody.content['application/json'].schema.$ref;
      const schema = ref
        ? res.body.components.schemas[ref.split('/').pop()!]
        : post.requestBody.content['application/json'].schema;

      expect(schema).toMatchObject({
        type: 'object',
        required: expect.arrayContaining(['title', 'skills']),
        properties: {
          title: { type: 'string', minLength: 3 },
          skills: { type: 'array', maxItems: 2 },
        },
        additionalProperties: false,
      });

      const param = res.body.paths['/api/v1/probe/{id}'].get.parameters[0];
      expect(param).toMatchObject({
        name: 'id',
        in: 'path',
        schema: { type: 'string', format: 'uuid' },
      });
    });
  });
});
