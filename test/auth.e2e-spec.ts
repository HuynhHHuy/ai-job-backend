import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { hashRefreshToken } from '../src/auth/token.service.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { setupApp } from '../src/setup-app.js';

const PASSWORD = 'matkhau123';

/** The `__Secure-refresh` cookie of a response: its value and attributes. */
function refreshCookie(res: request.Response): {
  value: string;
  attributes: string;
} {
  const header = ([] as string[])
    .concat(res.headers['set-cookie'] ?? [])
    .find((cookie) => cookie.startsWith('__Secure-refresh='));
  if (!header) {
    throw new Error('No __Secure-refresh cookie in the response');
  }
  const [pair, ...attributes] = header.split('; ');
  return {
    value: pair.slice('__Secure-refresh='.length),
    attributes: attributes.join('; '),
  };
}

// Auth endpoints (api-spec.md section 3.1) and the guards (S1-03 to S1-08).
describe.runIf(process.env.HAS_DATABASE)('Auth (e2e)', () => {
  let app: NestExpressApplication<App>;
  let http: App;
  let prisma: PrismaService;
  let emailCount = 0;

  const newEmail = () => `user${++emailCount}@example.com`;

  const register = (
    body: Partial<Record<string, unknown>> = {},
  ): request.Test =>
    request(http)
      .post('/api/v1/auth/register')
      .send({
        email: newEmail(),
        password: PASSWORD,
        fullName: 'Nguyễn Văn A',
        role: 'CANDIDATE',
        ...body,
      });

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
    prisma = app.get(PrismaService);
  });

  afterAll(async () => {
    await app.close();
  });

  describe('POST /auth/register (S1-03, AUTH-01)', () => {
    it('creates the account, signs it in and sets the refresh cookie', async () => {
      const email = newEmail();
      const res = await register({ email, role: 'RECRUITER' }).expect(201);

      expect(res.body).toEqual({
        accessToken: expect.any(String),
        expiresIn: 900,
        user: {
          id: expect.stringMatching(/^[0-9a-f-]{36}$/),
          email,
          role: 'RECRUITER',
          status: 'ACTIVE',
          fullName: 'Nguyễn Văn A',
          phone: null,
          createdAt: expect.stringMatching(/Z$/),
        },
      });
      expect(JSON.stringify(res.body)).not.toMatch(/password|Hash/i);

      const cookie = refreshCookie(res);
      expect(cookie.value).toMatch(/^[A-Za-z0-9_-]{43}$/);
      expect(cookie.attributes).toMatch(/Max-Age=604800/);
      expect(cookie.attributes).toMatch(/Path=\/api\/v1\/auth/);
      expect(cookie.attributes).toMatch(/HttpOnly/);
      expect(cookie.attributes).toMatch(/Secure/);
      expect(cookie.attributes).toMatch(/SameSite=Lax/);
      expect(cookie.attributes).not.toMatch(/Domain/i);

      const user = await prisma.user.findUniqueOrThrow({ where: { email } });
      expect(user.passwordHash).toMatch(/^\$argon2id\$/);
      // Only the hash of the refresh token is stored (ADR-006).
      await expect(
        prisma.refreshToken.count({
          where: {
            userId: user.id,
            tokenHash: hashRefreshToken(cookie.value),
          },
        }),
      ).resolves.toBe(1);
    });

    it('refuses ADMIN as a role (AC3)', async () => {
      const res = await register({ role: 'ADMIN' }).expect(400);
      expect(res.body.code).toBe('VALIDATION_ERROR');
      expect(res.body.details).toEqual([
        expect.objectContaining({ field: 'role' }),
      ]);
    });

    it('lists every invalid field (AC1)', async () => {
      const res = await register({
        email: 'not-an-email',
        password: 'abcdefgh',
        fullName: ' A ',
      }).expect(400);
      expect(
        res.body.details.map((d: { field: string }) => d.field).sort(),
      ).toEqual(['email', 'fullName', 'password']);
    });

    it('refuses fields it does not declare', async () => {
      const res = await register({ status: 'ACTIVE' }).expect(400);
      expect(res.body.code).toBe('VALIDATION_ERROR');
    });

    it('answers 409 for a taken email in any case (AC2)', async () => {
      await register({ email: 'taken@example.com' }).expect(201);
      const res = await register({ email: '  TAKEN@Example.com ' }).expect(409);
      expect(res.body.code).toBe('EMAIL_ALREADY_EXISTS');
    });
  });
});
