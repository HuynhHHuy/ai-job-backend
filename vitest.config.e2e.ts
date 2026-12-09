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
const testDatabaseUrl = process.env.TEST_DATABASE_URL;

// Without a database, tests that need one are skipped (HAS_DATABASE). CI must
// never skip them silently.
if (process.env.CI && !testDatabaseUrl) {
  throw new Error('TEST_DATABASE_URL must be set in CI');
}

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    globals: true,
    root: './',
    include: ['**/*.e2e-spec.ts'],
    globalSetup: ['./test/global-setup.ts'],
    // Empties the tables before each file (TRUNCATE).
    setupFiles: ['./test/truncate-tables.ts'],
    // Files share one database: run them one at a time (test-plan OQ-T1).
    fileParallelism: false,
    // Read by ConfigModule when AppModule is imported, before any test runs.
    // Without a database, AppModule still boots on a placeholder URL: Prisma
    // connects only on the first query.
    env: {
      NODE_ENV: 'test',
      LOG_LEVEL: 'silent',
      DATABASE_URL:
        testDatabaseUrl ?? 'postgresql://placeholder@localhost:1/none',
      HAS_DATABASE: testDatabaseUrl ? '1' : '',
      // Not a secret: a visibly fake test key, 32+ bytes like a real one.
      JWT_SECRET: 'change-me-'.repeat(4),
    },
  },
});
