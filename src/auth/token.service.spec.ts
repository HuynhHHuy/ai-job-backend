import { JwtService } from '@nestjs/jwt';
import { hashRefreshToken, TokenService } from './token.service.js';

describe('TokenService', () => {
  const jwt = new JwtService({
    secret: 'unit-test-secret-0123456789abcdef0123',
    signOptions: { algorithm: 'HS256', expiresIn: 900 },
    verifyOptions: { algorithms: ['HS256'] },
  });
  const service = new TokenService(jwt);
  it('makes 32-byte refresh tokens and stores only their SHA-256', () => {
    const { token, tokenHash } = service.newRefreshToken();

    expect(Buffer.from(token, 'base64url')).toHaveLength(32);
    expect(tokenHash).toBe(hashRefreshToken(token));
    expect(tokenHash).toMatch(/^[0-9a-f]{64}$/);
    expect(service.newRefreshToken().token).not.toBe(token);
  });
});
