import { defineConfig } from 'vitest/config';

// A local .env (copied from .env.example) points DATABASE_URL at the
// ai-job-infra Postgres. CI has no database until S0-10, so tests that need
// one are skipped there (HAS_DATABASE) and AppModule boots on a placeholder
// URL: Prisma connects only on the first query.
try {
  process.loadEnvFile();
} catch {
  // No .env file.
}
const databaseUrl = process.env.DATABASE_URL;

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    globals: true,
    root: './',
    include: ['**/*.e2e-spec.ts'],
    // Read by ConfigModule when AppModule is imported, before any test runs.
    env: {
      NODE_ENV: 'test',
      LOG_LEVEL: 'silent',
      DATABASE_URL: databaseUrl ?? 'postgresql://placeholder@localhost:1/none',
      HAS_DATABASE: databaseUrl ? '1' : '',
    },
  },
});
