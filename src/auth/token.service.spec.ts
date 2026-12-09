import { JwtService } from '@nestjs/jwt';
import { hashRefreshToken, TokenService } from './token.service.js';

describe('TokenService', () => {
  const jwt = new JwtService({
    secret: 'unit-test-secret-0123456789abcdef0123',
    signOptions: { algorithm: 'HS256', expiresIn: 900 },
    verifyOptions: { algorithms: ['HS256'] },
  });
  const service = new TokenService(jwt);
  const user = {
    id: '01a259ee-69d4-76ea-96b4-df8aeeb9cff8',
    role: 'RECRUITER' as const,
  };

  it('round-trips the user through an access token', async () => {
    const token = await service.signAccessToken(user);
    await expect(service.verifyAccessToken(token)).resolves.toEqual(user);
  });

  it('returns null for an expired token or unexpected claims', async () => {
    const expired = await jwt.signAsync(
      { sub: user.id, role: user.role },
      { expiresIn: -1 },
    );
    const badRole = await jwt.signAsync({ sub: user.id, role: 'ROOT' });
    const noSub = await jwt.signAsync({ role: user.role });

    for (const token of [expired, badRole, noSub, 'garbage']) {
      await expect(service.verifyAccessToken(token)).resolves.toBeNull();
    }
  });

  it('makes 32-byte refresh tokens and stores only their SHA-256', () => {
    const { token, tokenHash } = service.newRefreshToken();

    expect(Buffer.from(token, 'base64url')).toHaveLength(32);
    expect(tokenHash).toBe(hashRefreshToken(token));
    expect(tokenHash).toMatch(/^[0-9a-f]{64}$/);
    expect(service.newRefreshToken().token).not.toBe(token);
  });
});
