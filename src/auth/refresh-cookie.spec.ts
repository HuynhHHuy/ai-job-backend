import type { Request } from 'express';
import { readRefreshCookie } from './refresh-cookie.js';

const withCookie = (cookie?: string) =>
  ({ headers: { cookie } }) as unknown as Request;

describe('readRefreshCookie', () => {
  it('finds the refresh cookie among others', () => {
    expect(
      readRefreshCookie(withCookie('a=1; __Secure-refresh=abc_-9; b=2')),
    ).toBe('abc_-9');
  });

  it.each([
    ['no Cookie header', undefined],
    ['other cookies only', 'a=1; refresh=abc'],
    ['an empty value', '__Secure-refresh='],
  ])('returns undefined with %s', (_case, cookie) => {
    expect(readRefreshCookie(withCookie(cookie))).toBeUndefined();
  });
});
