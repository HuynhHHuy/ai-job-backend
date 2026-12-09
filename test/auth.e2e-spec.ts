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

/** Decodes a JWT's payload without checking it. */
function claims(token: string): Record<string, unknown> {
  return JSON.parse(
    Buffer.from(token.split('.')[1], 'base64url').toString('utf8'),
  ) as Record<string, unknown>;
}

// Auth endpoints (api-spec.md section 3.1) and the guards (S1-03 to S1-08).
describe.runIf(process.env.HAS_DATABASE && process.env.HAS_REDIS)(
  'Auth (e2e)',
  () => {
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

    const login = (email: string, password = PASSWORD) =>
      request(http).post('/api/v1/auth/login').send({ email, password });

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
        const res = await register({ email: '  TAKEN@Example.com ' }).expect(
          409,
        );
        expect(res.body.code).toBe('EMAIL_ALREADY_EXISTS');
      });
    });

    describe('POST /auth/login (S1-04, AUTH-02)', () => {
      it('answers 200 with a 15-minute access token of sub and role only', async () => {
        const email = newEmail();
        const { body: registered } = await register({ email }).expect(201);

        const res = await login(email.toUpperCase()).expect(200);

        expect(res.body.user).toEqual(registered.user);
        expect(refreshCookie(res).value).not.toBe('');
        const payload = claims(res.body.accessToken);
        expect(Object.keys(payload).sort()).toEqual([
          'exp',
          'iat',
          'role',
          'sub',
        ]);
        expect(payload).toMatchObject({
          sub: registered.user.id,
          role: 'CANDIDATE',
        });
        expect(Number(payload.exp) - Number(payload.iat)).toBe(900);
      });

      it('gives an unknown email and a wrong password the same answer (AC2)', async () => {
        const email = newEmail();
        await register({ email }).expect(201);

        const wrongPassword = await login(email, 'sai12345').expect(401);
        const unknownEmail = await login(newEmail()).expect(401);

        for (const res of [wrongPassword, unknownEmail]) {
          expect(res.body).toMatchObject({
            code: 'INVALID_CREDENTIALS',
            message: 'Email hoặc mật khẩu không đúng',
          });
          expect(res.headers['set-cookie']).toBeUndefined();
        }
      });

      it('answers 403 to a locked account only with the right password (AC3, OQ-03)', async () => {
        const email = newEmail();
        await register({ email }).expect(201);
        await prisma.user.update({
          where: { email },
          data: { status: 'LOCKED' },
        });

        await login(email, 'sai12345').expect(401);
        const res = await login(email).expect(403);
        expect(res.body.code).toBe('ACCOUNT_LOCKED');
      });
    });

    describe('login rate limit (S1-05, AUTH-02 AC4)', () => {
      it('blocks the 6th attempt for 15 minutes, even with the right password', async () => {
        const email = newEmail();
        await register({ email }).expect(201);
        for (let i = 0; i < 5; i++) {
          await login(email, 'sai12345').expect(401);
        }

        const res = await login(email).expect(429);

        expect(res.body.code).toBe('TOO_MANY_LOGIN_ATTEMPTS');
        const retryAfter = Number(res.headers['retry-after']);
        expect(retryAfter).toBeGreaterThan(890);
        expect(retryAfter).toBeLessThanOrEqual(900);
      });

      it('counts per email: another account from the same IP still signs in', async () => {
        const blocked = newEmail();
        const other = newEmail();
        await register({ email: blocked }).expect(201);
        await register({ email: other }).expect(201);
        for (let i = 0; i < 5; i++) {
          await login(blocked, 'sai12345').expect(401);
        }

        await login(other).expect(200);
        // The email's case does not give a fresh counter.
        await login(blocked.toUpperCase()).expect(429);
      });

      it('resets the counter on a successful sign-in', async () => {
        const email = newEmail();
        await register({ email }).expect(201);
        for (let i = 0; i < 4; i++) {
          await login(email, 'sai12345').expect(401);
        }
        await login(email).expect(200);

        for (let i = 0; i < 4; i++) {
          await login(email, 'sai12345').expect(401);
        }
        await login(email).expect(200);
      });

      it('lets no more than 5 wrong passwords through when sent at once', async () => {
        const email = newEmail();
        await register({ email }).expect(201);

        const statuses = (
          await Promise.all(
            Array.from({ length: 12 }, () => login(email, 'sai12345')),
          )
        ).map((res) => res.status);

        expect(statuses.filter((s) => s === 401)).toHaveLength(5);
        expect(statuses.filter((s) => s === 429)).toHaveLength(7);
      });
    });
  },
);
