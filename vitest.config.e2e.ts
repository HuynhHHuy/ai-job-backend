import { defineConfig } from 'vitest/config';

// E2E tests run against TEST_DATABASE_URL: a database of its own, separate
// from the dev database in DATABASE_URL (test-plan.md section 3.1), migrated
// before every run (test/global-setup.ts). CI sets it to the
// Postgres service container; locally it comes from .env (.env.example).
try {
  process.loadEnvFile();
} catch {
  // No .env file.
}
const testDatabaseUrl = process.env.TEST_DATABASE_URL || undefined;
const testRedisUrl = process.env.TEST_REDIS_URL || undefined;
const testS3Endpoint = process.env.TEST_S3_ENDPOINT || undefined;

// Without a database, Redis, or storage, tests that need them are skipped
// (HAS_DATABASE, HAS_REDIS, HAS_STORAGE). CI must never skip them silently.
if (process.env.CI && !(testDatabaseUrl && testRedisUrl && testS3Endpoint)) {
  throw new Error(
    'TEST_DATABASE_URL, TEST_REDIS_URL and TEST_S3_ENDPOINT must be set in CI',
  );
}

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    globals: true,
    root: './',
    include: ['**/*.e2e-spec.ts'],
    globalSetup: ['./test/global-setup.ts'],
    // Empties the tables before each file (TRUNCATE).
    setupFiles: ['./test/truncate-tables.ts', './test/flush-redis.ts'],
    // Files share one database: run them one at a time (test-plan OQ-T1).
    fileParallelism: false,
    // Read by ConfigModule when AppModule is imported, before any test runs.
    // Without a database, AppModule still boots on a placeholder URL: Prisma
    // connects only on the first query.
    env: {
      NODE_ENV: 'test',
      LOG_LEVEL: 'silent',
      RUN_WORKER_IN_API: 'false',
      DATABASE_URL:
        testDatabaseUrl ?? 'postgresql://placeholder@localhost:1/none',
      HAS_DATABASE: testDatabaseUrl ? '1' : '',
      // Like Prisma, the Redis client connects on the first command.
      REDIS_URL: testRedisUrl ?? 'redis://localhost:1',
      HAS_REDIS: testRedisUrl ? '1' : '',
      // Not a secret: a visibly fake test key, 32+ bytes like a real one.
      JWT_SECRET: 'change-me-'.repeat(4),
      WEB_ORIGINS: 'http://localhost:3001',
      S3_ENDPOINT: testS3Endpoint ?? 'http://localhost:1',
      S3_REGION: 'us-east-1',
      S3_BUCKET: process.env.TEST_S3_BUCKET ?? 'ai-job-cvs-test',
      S3_ACCESS_KEY_ID: process.env.TEST_S3_ACCESS_KEY_ID ?? 'test-key',
      S3_SECRET_ACCESS_KEY:
        process.env.TEST_S3_SECRET_ACCESS_KEY ?? 'test-secret',
      S3_FORCE_PATH_STYLE: 'true',
      HAS_STORAGE: testS3Endpoint ? '1' : '',
    },
  },
});
