import { Redis } from 'ioredis';

/**
 * Runs before each e2e file (setupFiles), like truncate-tables.ts: empties
 * the test Redis database so counters such as failed sign-ins never leak
 * from one file to another (test-plan.md section 3.2). Only the database of
 * TEST_REDIS_URL (index 15 by default) is flushed.
 */
beforeAll(async () => {
  if (!process.env.HAS_REDIS) {
    return;
  }
  const redis = new Redis(process.env.REDIS_URL ?? '');
  try {
    await redis.flushdb();
  } finally {
    redis.disconnect();
  }
});
