import { Inject, Injectable } from '@nestjs/common';
import type { Redis } from 'ioredis';
import { REDIS } from '../redis/redis.module.js';

/** 5 failed sign-ins per IP + email within 15 minutes (AUTH-02 AC4, NFR-09). */
export const MAX_FAILED_LOGINS = 5;
export const FAILED_LOGIN_WINDOW_SECONDS = 15 * 60;

/**
 * Counts the attempt and checks the limit in one step, so parallel requests
 * can't all pass the check before any of them is counted. Over the limit, the
 * attempt is taken back and the seconds left are returned; otherwise 0.
 * EXPIRE NX: the window runs from the first failure, later ones don't extend it.
 */
const RESERVE_SCRIPT = `
local count = redis.call('INCR', KEYS[1])
redis.call('EXPIRE', KEYS[1], ARGV[1], 'NX')
if count > tonumber(ARGV[2]) then
  redis.call('DECR', KEYS[1])
  return redis.call('TTL', KEYS[1])
end
return 0
`;

/** Gives one attempt back, unless the window already ended (no key left). */
const RELEASE_SCRIPT = `
if tonumber(redis.call('GET', KEYS[1]) or '0') > 0 then
  redis.call('DECR', KEYS[1])
end
return 0
`;

/**
 * Counter of failed sign-ins in Redis (architecture.md section 7: INCR +
 * EXPIRE, not the throttler, which counts every request). Every attempt is
 * counted before the password is checked (`reserve`); a wrong password leaves
 * it counted, a right one deletes the counter (`reset`), and a right password
 * on a locked account gives the attempt back (`release`).
 */
@Injectable()
export class LoginAttemptsService {
  constructor(@Inject(REDIS) private readonly redis: Redis) {}

  /**
   * Counts one attempt. Returns null when it may go ahead, or the seconds
   * until sign-in is allowed again when the limit is reached.
   */
  async reserve(ip: string | null, email: string): Promise<number | null> {
    const blockedFor = Number(
      await this.redis.eval(
        RESERVE_SCRIPT,
        1,
        this.key(ip, email),
        FAILED_LOGIN_WINDOW_SECONDS,
        MAX_FAILED_LOGINS,
      ),
    );
    if (blockedFor === 0) {
      return null;
    }
    // The script just set an expiry, so TTL is positive; kept as a fallback.
    return blockedFor > 0 ? blockedFor : FAILED_LOGIN_WINDOW_SECONDS;
  }

  /** Takes back an attempt that was not a failure. */
  async release(ip: string | null, email: string): Promise<void> {
    await this.redis.eval(RELEASE_SCRIPT, 1, this.key(ip, email));
  }

  async reset(ip: string | null, email: string): Promise<void> {
    await this.redis.del(this.key(ip, email));
  }

  private key(ip: string | null, email: string): string {
    // Emails compare case-insensitively (citext), so must the counter. Without
    // an address (socket already closed) attempts share one counter.
    return `login-failures:${ip ?? 'unknown'}:${email.toLowerCase()}`;
  }
}
