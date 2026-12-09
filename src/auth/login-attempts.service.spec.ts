import {
  FAILED_LOGIN_WINDOW_SECONDS,
  LoginAttemptsService,
  MAX_FAILED_LOGINS,
} from './login-attempts.service.js';

describe('LoginAttemptsService', () => {
  let redis: { eval: ReturnType<typeof vi.fn>; del: ReturnType<typeof vi.fn> };
  let service: LoginAttemptsService;

  beforeEach(() => {
    redis = { eval: vi.fn().mockResolvedValue(0), del: vi.fn() };
    service = new LoginAttemptsService(redis as never);
  });

  it('counts per IP and lowercased email in one script call', async () => {
    await expect(
      service.reserve('203.0.113.7', 'An@Example.com'),
    ).resolves.toBe(null);

    expect(redis.eval).toHaveBeenCalledWith(
      expect.any(String),
      1,
      'login-failures:203.0.113.7:an@example.com',
      FAILED_LOGIN_WINDOW_SECONDS,
      MAX_FAILED_LOGINS,
    );
  });

  it('returns the seconds left when the limit is reached', async () => {
    redis.eval.mockResolvedValue(312);

    await expect(
      service.reserve('203.0.113.7', 'an@example.com'),
    ).resolves.toBe(312);
  });

  it('counts clients without an address under one key', async () => {
    await service.reserve(null, 'an@example.com');
    await service.reset(null, 'an@example.com');

    expect(redis.eval.mock.calls[0][2]).toBe(
      'login-failures:unknown:an@example.com',
    );
    expect(redis.del).toHaveBeenCalledWith(
      'login-failures:unknown:an@example.com',
    );
  });
});
