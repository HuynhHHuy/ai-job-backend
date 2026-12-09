import type { CookieOptions, Request, Response } from 'express';
import { REFRESH_TOKEN_TTL_SECONDS } from './token.service.js';

/**
 * The refresh token's cookie (api-spec.md section 1.2, ADR-010):
 * `__Secure-refresh; HttpOnly; Secure; SameSite=Lax; Path=/api/v1/auth`,
 * 7 days, no `Domain` (sent back to the API host only). Browsers accept
 * `Secure` on http://localhost, so local development works too.
 */
export const REFRESH_COOKIE = '__Secure-refresh';

const OPTIONS: CookieOptions = {
  httpOnly: true,
  secure: true,
  sameSite: 'lax',
  path: '/api/v1/auth',
};

export function setRefreshCookie(res: Response, token: string): void {
  res.cookie(REFRESH_COOKIE, token, {
    ...OPTIONS,
    maxAge: REFRESH_TOKEN_TTL_SECONDS * 1000,
  });
}

/** `Max-Age=0`: the browser drops the cookie. */
export function clearRefreshCookie(res: Response): void {
  res.cookie(REFRESH_COOKIE, '', { ...OPTIONS, maxAge: 0 });
}

/** Reads the cookie from the header; the app has no cookie parser. */
export function readRefreshCookie(req: Request): string | undefined {
  for (const pair of req.headers.cookie?.split(';') ?? []) {
    const index = pair.indexOf('=');
    if (index > 0 && pair.slice(0, index).trim() === REFRESH_COOKIE) {
      const value = pair.slice(index + 1).trim();
      return value === '' ? undefined : value;
    }
  }
  return undefined;
}
