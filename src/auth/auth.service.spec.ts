import { AppError } from '../common/errors/app-error.js';
import { Prisma } from '../generated/prisma/client.js';
import type { UserRow } from '../users/user.schema.js';
import type { UsersRepository } from '../users/users.repository.js';
import { AuthService } from './auth.service.js';
import type { RefreshTokensRepository } from './refresh-tokens.repository.js';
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
  let service: AuthService;

  beforeEach(() => {
    users = {
      create: vi.fn().mockResolvedValue(user),
    };
    refreshTokens = {
      create: vi.fn(),
    };
    const tokens = new TokenService({
      signAsync: vi.fn().mockResolvedValue('access-token'),
      verifyAsync: vi.fn(),
    } as never);
    service = new AuthService(users as never, refreshTokens as never, tokens);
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
});
