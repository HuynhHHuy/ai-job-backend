import type { Request } from 'express';
import { clientInfo } from './auth.controller.js';

const request = (
  ip: string | undefined,
  remoteAddress: string | undefined,
  userAgent?: string,
) =>
  ({
    ip,
    socket: { remoteAddress },
    headers: { 'user-agent': userAgent },
  }) as unknown as Request;

describe('clientInfo', () => {
  it('takes the address Express resolved (trust proxy)', () => {
    expect(clientInfo(request('203.0.113.7', '10.0.0.2', 'vitest'))).toEqual({
      ip: '203.0.113.7',
      userAgent: 'vitest',
    });
  });

  it('gives null, not a placeholder, once the socket has no address', () => {
    // A placeholder such as 'unknown' would fail the inet column with a 500.
    expect(clientInfo(request(undefined, undefined))).toEqual({
      ip: null,
      userAgent: null,
    });
  });

  it('cuts the user agent to 512 characters', () => {
    const info = clientInfo(request('203.0.113.7', undefined, 'a'.repeat(600)));
    expect(info.userAgent).toHaveLength(512);
  });
});
