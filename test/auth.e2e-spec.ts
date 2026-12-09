import { Controller, Get } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { Roles } from '../src/auth/decorators/roles.decorator.js';
import { hashRefreshToken } from '../src/auth/token.service.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { setupApp } from '../src/setup-app.js';

const ORIGIN = 'http://localhost:3001';
const PASSWORD = 'matkhau123';

/** A route only admins may call, to exercise `@Roles()` (S1-08). */
@Controller('admin-probe')
class AdminProbeController {
  @Get()
  @Roles('ADMIN')
  get() {
    return { ok: true };
  }
}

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
    let jwt: JwtService;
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

    const refresh = (token?: string) => {
      const req = request(http)
        .post('/api/v1/auth/refresh')
        .set('Origin', ORIGIN);
      return token ? req.set('Cookie', `__Secure-refresh=${token}`) : req;
    };

    beforeAll(async () => {
      const moduleRef = await Test.createTestingModule({
        imports: [AppModule],
        controllers: [AdminProbeController],
      }).compile();
      app = moduleRef.createNestApplication<NestExpressApplication<App>>({
        bufferLogs: true,
      });
      setupApp(app);
      await app.init();
      http = app.getHttpServer();
      prisma = app.get(PrismaService);
      jwt = app.get(JwtService, { strict: false });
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

    describe('POST /auth/refresh (S1-06, AUTH-03)', () => {
      it('rotates: new cookie and access token, old token revoked in the same family', async () => {
        const first = refreshCookie(await register().expect(201)).value;

        const res = await refresh(first).expect(200);

        const second = refreshCookie(res).value;
        expect(second).not.toBe(first);
        expect(res.body).toMatchObject({
          expiresIn: 900,
          user: { role: 'CANDIDATE' },
        });
        await request(http)
          .get('/api/v1/me')
          .auth(res.body.accessToken, { type: 'bearer' })
          .expect(200);

        const old = await prisma.refreshToken.findUniqueOrThrow({
          where: { tokenHash: hashRefreshToken(first) },
          include: { replacedBy: true },
        });
        expect(old.revokedAt).not.toBeNull();
        expect(old.replacedBy?.tokenHash).toBe(hashRefreshToken(second));
        expect(old.replacedBy?.familyId).toBe(old.familyId);
      });

      it('on reuse of a rotated token, revokes every session of the user (AC2, OQ-01)', async () => {
        const email = newEmail();
        const first = refreshCookie(
          await register({ email }).expect(201),
        ).value;
        const otherDevice = refreshCookie(await login(email).expect(200)).value;
        const second = refreshCookie(await refresh(first).expect(200)).value;

        const res = await refresh(first).expect(401);

        expect(res.body.code).toBe('REFRESH_TOKEN_INVALID');
        expect(refreshCookie(res)).toMatchObject({ value: '' });
        expect(refreshCookie(res).attributes).toMatch(/Max-Age=0/);
        await refresh(second).expect(401);
        await refresh(otherDevice).expect(401);
        const { id } = await prisma.user.findUniqueOrThrow({
          where: { email },
        });
        await expect(
          prisma.refreshToken.count({ where: { userId: id, revokedAt: null } }),
        ).resolves.toBe(0);
      });

      it('lets only one of two concurrent refreshes with the same token win', async () => {
        const token = refreshCookie(await register().expect(201)).value;

        const statuses = (
          await Promise.all([refresh(token), refresh(token)])
        ).map((res) => res.status);

        expect(statuses).toContain(401);
      });

      it.each([
        ['no cookie', undefined],
        ['an unknown token', 'x'.repeat(43)],
      ])('answers 401 and clears the cookie with %s', async (_case, token) => {
        const res = await refresh(token).expect(401);
        expect(res.body.code).toBe('REFRESH_TOKEN_INVALID');
        expect(refreshCookie(res).attributes).toMatch(/Max-Age=0/);
      });

      it('answers 401 for an expired token', async () => {
        const token = refreshCookie(await register().expect(201)).value;
        await prisma.refreshToken.update({
          where: { tokenHash: hashRefreshToken(token) },
          data: { expiresAt: new Date(Date.now() - 1000) },
        });

        await refresh(token).expect(401);
      });

      it('answers 403 ACCOUNT_LOCKED for a locked account', async () => {
        const email = newEmail();
        const token = refreshCookie(
          await register({ email }).expect(201),
        ).value;
        await prisma.user.update({
          where: { email },
          data: { status: 'LOCKED' },
        });

        const res = await refresh(token).expect(403);
        expect(res.body.code).toBe('ACCOUNT_LOCKED');
      });

      it.each([
        ['without Origin', undefined],
        ['from another site', 'https://evil.example.com'],
      ])(
        'answers 403 ORIGIN_NOT_ALLOWED %s (NFR-10, OQ-05)',
        async (_case, origin) => {
          const token = refreshCookie(await register().expect(201)).value;
          const req = request(http)
            .post('/api/v1/auth/refresh')
            .set('Cookie', `__Secure-refresh=${token}`);

          const res = await (origin ? req.set('Origin', origin) : req).expect(
            403,
          );

          expect(res.body.code).toBe('ORIGIN_NOT_ALLOWED');
          // The token was not spent.
          await refresh(token).expect(200);
        },
      );
    });

    describe('POST /auth/logout (S1-07, AUTH-04)', () => {
      const logout = (token?: string, origin: string | null = ORIGIN) => {
        let req = request(http).post('/api/v1/auth/logout');
        if (origin) req = req.set('Origin', origin);
        return token ? req.set('Cookie', `__Secure-refresh=${token}`) : req;
      };

      it('revokes the token and clears the cookie, other sessions stay', async () => {
        const email = newEmail();
        const token = refreshCookie(
          await register({ email }).expect(201),
        ).value;
        const otherDevice = refreshCookie(await login(email).expect(200)).value;

        const res = await logout(token).expect(204);

        expect(refreshCookie(res).attributes).toMatch(/Max-Age=0/);
        await refresh(token).expect(401);
        await refresh(otherDevice).expect(200);
      });

      it('answers 204 without a cookie or with an unknown token (idempotent)', async () => {
        await logout().expect(204);
        await logout('x'.repeat(43)).expect(204);
      });

      it('answers 403 ORIGIN_NOT_ALLOWED without Origin', async () => {
        const res = await logout(undefined, null).expect(403);
        expect(res.body.code).toBe('ORIGIN_NOT_ALLOWED');
      });
    });

    describe('guards and GET /me (S1-08, AUTH-05)', () => {
      it('GET /me returns the signed-in user', async () => {
        const { body } = await register().expect(201);

        const res = await request(http)
          .get('/api/v1/me')
          .auth(body.accessToken, { type: 'bearer' })
          .expect(200);

        expect(res.body).toEqual(body.user);
      });

      it.each([
        ['no Authorization header', undefined],
        ['another scheme', 'Basic abc'],
        ['a malformed token', 'Bearer not.a.jwt'],
      ])('answers 401 UNAUTHENTICATED with %s (AC1)', async (_case, header) => {
        const req = request(http).get('/api/v1/me');
        const res = await (
          header ? req.set('Authorization', header) : req
        ).expect(401);
        expect(res.body).toMatchObject({
          statusCode: 401,
          code: 'UNAUTHENTICATED',
          details: [],
        });
      });

      it('answers 401 for an expired token, a foreign key and alg none', async () => {
        const { body } = await register().expect(201);
        const sub = body.user.id;
        const expired = await jwt.signAsync(
          { sub, role: 'CANDIDATE' },
          { expiresIn: -10 },
        );
        const foreign = await new JwtService({
          secret: 'another-secret-0123456789abcdef0123456789',
        }).signAsync({ sub, role: 'ADMIN' });
        const unsigned = [
          Buffer.from('{"alg":"none","typ":"JWT"}').toString('base64url'),
          Buffer.from(JSON.stringify({ sub, role: 'ADMIN' })).toString(
            'base64url',
          ),
          '',
        ].join('.');

        for (const token of [expired, foreign, unsigned]) {
          await request(http)
            .get('/api/v1/me')
            .auth(token, { type: 'bearer' })
            .expect(401);
        }
      });

      it('answers 403 FORBIDDEN to a role @Roles() does not list', async () => {
        const { body } = await register({ role: 'RECRUITER' }).expect(201);

        const res = await request(http)
          .get('/api/v1/admin-probe')
          .auth(body.accessToken, { type: 'bearer' })
          .expect(403);

        expect(res.body.code).toBe('FORBIDDEN');
      });

      it('lets a listed role through @Roles()', async () => {
        const { body } = await register().expect(201);
        const adminToken = await jwt.signAsync({
          sub: body.user.id,
          role: 'ADMIN',
        });

        await request(http)
          .get('/api/v1/admin-probe')
          .auth(adminToken, { type: 'bearer' })
          .expect(200, { ok: true });
      });

      it('keeps /health public', async () => {
        await request(http).get('/health').expect(200);
      });
    });
  },
);
