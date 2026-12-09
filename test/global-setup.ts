import { execSync } from 'node:child_process';

/**
 * Runs once before the e2e files: applies pending migrations to the test
 * database (test-plan.md section 3.2). Nothing is dropped or reset: in CI the
 * database is a fresh service container, so it starts empty; locally, data
 * left by earlier runs is cleared between files with TRUNCATE (from S1-01,
 * when the first tables exist).
 */
export default function setup(): void {
  const url = process.env.TEST_DATABASE_URL;
  if (!url) {
    return;
  }

  // Tests write to and truncate this database: refuse anything that is not
  // clearly a test database, such as a DATABASE_URL copied by mistake.
  const name = new URL(url).pathname.slice(1);
  if (!name.endsWith('_test')) {
    throw new Error(
      `TEST_DATABASE_URL must name a database ending in "_test", got "${name}"`,
    );
  }

  execSync('pnpm exec prisma migrate deploy', {
    env: { ...process.env, DATABASE_URL: url },
    stdio: 'pipe',
  });
}
