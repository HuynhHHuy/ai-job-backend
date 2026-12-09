import { createHash, randomBytes } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { z } from 'zod';
import type { AuthUser } from './decorators/current-user.decorator.js';

/** Refresh token lifetime: 7 days, also the cookie's Max-Age (ADR-006). */
export const REFRESH_TOKEN_TTL_SECONDS = 7 * 24 * 60 * 60;

const accessClaimsSchema = z.object({
  sub: z.uuid(),
  role: z.enum(['CANDIDATE', 'RECRUITER', 'ADMIN']),
});

/**
 * Access tokens: JWT HS256 with only `sub`, `role`, `iat`, `exp`, valid 15
 * minutes (architecture.md section 5.4). Refresh tokens: 32 random bytes,
 * stored only as their SHA-256 (ADR-006).
 */
@Injectable()
export class TokenService {
  constructor(private readonly jwt: JwtService) {}

  signAccessToken(user: AuthUser): Promise<string> {
    return this.jwt.signAsync({ sub: user.id, role: user.role });
  }

  /** The caller, or null when the token is malformed, forged or expired. */
  async verifyAccessToken(token: string): Promise<AuthUser | null> {
    try {
      const claims = accessClaimsSchema.parse(
        await this.jwt.verifyAsync<object>(token),
      );
      return { id: claims.sub, role: claims.role };
    } catch {
      return null;
    }
  }

  newRefreshToken(): { token: string; tokenHash: string } {
    const token = randomBytes(32).toString('base64url');
    return { token, tokenHash: hashRefreshToken(token) };
  }
}

export function hashRefreshToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}
