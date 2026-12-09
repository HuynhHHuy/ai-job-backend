import { AppError } from '../common/errors/app-error.js';
import { Prisma } from '../generated/prisma/client.js';
import type { UserRow } from '../users/user.schema.js';
import type { UsersRepository } from '../users/users.repository.js';
import { AuthService } from './auth.service.js';
import type { LoginAttemptsService } from './login-attempts.service.js';
import { hashPassword } from './password.js';
import type {
  RefreshTokensRepository,
  StoredRefreshToken,
} from './refresh-tokens.repository.js';
import { hashRefreshToken, TokenService } from './token.service.js';

const client = { ip: '203.0.113.7', userAgent: 'vitest' };

const user: UserRow = {
  id: '01a259ee-69d4-76ea-96b4-df8aeeb9cff8',
  email: 'an@example.com',
  role: 'CANDIDATE',
  status: 'ACTIVE',
  fullName: 'An',
  phone: null,
  createdAt: new Date('2026-12-09T00:00:00.000Z'),
};

/** Resolves to the AppError code a promise rejects with. */
async function errorCode(promise: Promise<unknown>): Promise<string> {
  const error: unknown = await promise.then(
    () => undefined,
    (e: unknown) => e,
  );
  if (!(error instanceof AppError)) {
    throw new Error(`Expected an AppError, got ${String(error)}`);
  }
  return error.code;
}

describe('AuthService', () => {
  let users: { [K in keyof UsersRepository]: ReturnType<typeof vi.fn> };
  let refreshTokens: {
    [K in keyof RefreshTokensRepository]: ReturnType<typeof vi.fn>;
  };
  let attempts: {
    [K in keyof LoginAttemptsService]: ReturnType<typeof vi.fn>;
  };
  let service: AuthService;
  let passwordHash: string;

  beforeAll(async () => {
    passwordHash = await hashPassword('matkhau123');
  });

  beforeEach(() => {
    users = {
      findById: vi.fn(),
      findForSignIn: vi.fn(),
      create: vi.fn().mockResolvedValue(user),
    };
    refreshTokens = {
      create: vi.fn(),
      findByHash: vi.fn(),
      rotate: vi.fn().mockResolvedValue(true),
      revokeByHash: vi.fn(),
      revokeAllForUser: vi.fn(),
    };
    attempts = {
      reserve: vi.fn().mockResolvedValue(null),
      release: vi.fn(),
      reset: vi.fn(),
    };
    const tokens = new TokenService({
      signAsync: vi.fn().mockResolvedValue('access-token'),
      verifyAsync: vi.fn(),
    } as never);
    service = new AuthService(
      users as never,
      refreshTokens as never,
      tokens,
      attempts as never,
    );
  });

  describe('register', () => {
    it('stores an argon2id hash and starts a session', async () => {
      const session = await service.register(
        {
          email: 'an@example.com',
          password: 'matkhau123',
          fullName: 'An',
          role: 'CANDIDATE',
        },
        client,
      );

      const data = users.create.mock.calls[0][0] as { passwordHash: string };
      expect(data.passwordHash).toMatch(/^\$argon2id\$/);
      expect(session).toMatchObject({
        accessToken: 'access-token',
        expiresIn: 900,
        user: { id: user.id, createdAt: '2026-12-09T00:00:00.000Z' },
      });
      expect(refreshTokens.create).toHaveBeenCalledWith(
        expect.objectContaining({
          userId: user.id,
          tokenHash: hashRefreshToken(session.refreshToken),
          ip: client.ip,
          userAgent: 'vitest',
        }),
      );
    });

    it('stores no address when the client has none (inet column)', async () => {
      await service.register(
        {
          email: 'an@example.com',
          password: 'matkhau123',
          fullName: 'An',
          role: 'CANDIDATE',
        },
        { ip: null, userAgent: null },
      );

      expect(refreshTokens.create).toHaveBeenCalledWith(
        expect.objectContaining({ ip: null, userAgent: null }),
      );
    });

    it('turns a unique violation into EMAIL_ALREADY_EXISTS', async () => {
      users.create.mockRejectedValue(
        new Prisma.PrismaClientKnownRequestError('Unique constraint', {
          code: 'P2002',
          clientVersion: 'test',
        }),
      );

      await expect(
        errorCode(
          service.register(
            {
              email: 'an@example.com',
              password: 'matkhau123',
              fullName: 'An',
              role: 'CANDIDATE',
            },
            client,
          ),
        ),
      ).resolves.toBe('EMAIL_ALREADY_EXISTS');
    });
  });

  describe('login', () => {
    const body = { email: 'an@example.com', password: 'matkhau123' };

    it('refuses while blocked, before reading the user', async () => {
      attempts.reserve.mockResolvedValue(120);

      const error = await service.login(body, client).catch((e: unknown) => e);

      expect(error).toMatchObject({
        code: 'TOO_MANY_LOGIN_ATTEMPTS',
        headers: { 'Retry-After': '120' },
      });
      expect(users.findForSignIn).not.toHaveBeenCalled();
    });

    it('counts a wrong password and an unknown email the same way', async () => {
      users.findForSignIn.mockResolvedValueOnce({ ...user, passwordHash });
      await expect(
        errorCode(service.login({ ...body, password: 'sai12345' }, client)),
      ).resolves.toBe('INVALID_CREDENTIALS');

      users.findForSignIn.mockResolvedValueOnce(null);
      await expect(errorCode(service.login(body, client))).resolves.toBe(
        'INVALID_CREDENTIALS',
      );

      // Counted by reserve(), before the password check; never given back.
      expect(attempts.reserve).toHaveBeenCalledTimes(2);
      expect(attempts.release).not.toHaveBeenCalled();
      expect(attempts.reset).not.toHaveBeenCalled();
    });

    it('answers ACCOUNT_LOCKED only after the password matched', async () => {
      users.findForSignIn.mockResolvedValue({
        ...user,
        status: 'LOCKED',
        passwordHash,
      });

      await expect(errorCode(service.login(body, client))).resolves.toBe(
        'ACCOUNT_LOCKED',
      );
      // The password matched: not a failure, the attempt is given back.
      expect(attempts.release).toHaveBeenCalledWith(client.ip, body.email);
      expect(attempts.reset).not.toHaveBeenCalled();
      expect(refreshTokens.create).not.toHaveBeenCalled();
    });

    it('resets the counter and starts a new family on success', async () => {
      users.findForSignIn.mockResolvedValue({ ...user, passwordHash });

      await service.login(body, client);
      await service.login(body, client);

      expect(attempts.reset).toHaveBeenCalledWith(client.ip, body.email);
      const [first, second] = refreshTokens.create.mock.calls.map(
        ([row]) => (row as { familyId: string }).familyId,
      );
      expect(first).not.toBe(second);
    });
  });

  describe('refresh', () => {
    const stored = (
      overrides: Partial<StoredRefreshToken> = {},
    ): StoredRefreshToken => ({
      id: 'old-id',
      userId: user.id,
      familyId: 'family-1',
      expiresAt: new Date(Date.now() + 60_000),
      revokedAt: null,
      replacedById: null,
      user,
      ...overrides,
    });

    it('rotates within the same family', async () => {
      refreshTokens.findByHash.mockResolvedValue(stored());

      const session = await service.refresh('token', client);

      expect(refreshTokens.findByHash).toHaveBeenCalledWith(
        hashRefreshToken('token'),
      );
      expect(refreshTokens.rotate).toHaveBeenCalledWith(
        'old-id',
        expect.objectContaining({
          familyId: 'family-1',
          tokenHash: hashRefreshToken(session.refreshToken),
        }),
      );
      expect(session.refreshToken).not.toBe('token');
    });

    it.each([
      ['no token', undefined, null],
      ['an unknown token', 'token', null],
      ['an expired token', 'token', stored({ expiresAt: new Date(0) })],
      ['a token revoked at logout', 'token', stored({ revokedAt: new Date() })],
    ])('refuses %s without revoking other sessions', async (_c, token, row) => {
      refreshTokens.findByHash.mockResolvedValue(row);

      await expect(errorCode(service.refresh(token, client))).resolves.toBe(
        'REFRESH_TOKEN_INVALID',
      );
      expect(refreshTokens.revokeAllForUser).not.toHaveBeenCalled();
      expect(refreshTokens.rotate).not.toHaveBeenCalled();
    });

    it('revokes every token of the user when a rotated token comes back', async () => {
      refreshTokens.findByHash.mockResolvedValue(
        stored({ revokedAt: new Date(), replacedById: 'new-id' }),
      );

      await expect(errorCode(service.refresh('token', client))).resolves.toBe(
        'REFRESH_TOKEN_INVALID',
      );
      expect(refreshTokens.revokeAllForUser).toHaveBeenCalledWith(user.id);
    });

    it('treats losing a concurrent rotation as reuse', async () => {
      refreshTokens.findByHash.mockResolvedValue(stored());
      refreshTokens.rotate.mockResolvedValue(false);

      await expect(errorCode(service.refresh('token', client))).resolves.toBe(
        'REFRESH_TOKEN_INVALID',
      );
      expect(refreshTokens.revokeAllForUser).toHaveBeenCalledWith(user.id);
    });

    it('answers ACCOUNT_LOCKED for a locked user, keeping the token', async () => {
      refreshTokens.findByHash.mockResolvedValue(
        stored({ user: { ...user, status: 'LOCKED' } }),
      );

      await expect(errorCode(service.refresh('token', client))).resolves.toBe(
        'ACCOUNT_LOCKED',
      );
      expect(refreshTokens.rotate).not.toHaveBeenCalled();
    });
  });

  describe('logout', () => {
    it('revokes the token by its hash, and does nothing without one', async () => {
      await service.logout('token');
      await service.logout(undefined);

      expect(refreshTokens.revokeByHash).toHaveBeenCalledTimes(1);
      expect(refreshTokens.revokeByHash).toHaveBeenCalledWith(
        hashRefreshToken('token'),
      );
    });
  });
});
