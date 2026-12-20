import { CreateBucketCommand, S3Client } from '@aws-sdk/client-s3';
import { execSync } from 'node:child_process';

/**
 * Runs once before the e2e files: applies pending migrations to the test
 * database (test-plan.md section 3.2) and ensures the test S3 bucket exists.
 */
export default async function setup(): Promise<void> {
  const url = process.env.TEST_DATABASE_URL;
  if (url) {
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

  const s3Endpoint = process.env.TEST_S3_ENDPOINT;
  if (s3Endpoint) {
    const bucket = process.env.TEST_S3_BUCKET ?? 'ai-job-cvs-test';
    if (!bucket.endsWith('-test') && !bucket.endsWith('_test')) {
      throw new Error(
        `TEST_S3_BUCKET must end in "-test" or "_test", got "${bucket}"`,
      );
    }
    const client = new S3Client({
      endpoint: s3Endpoint,
      region: 'us-east-1',
      forcePathStyle: true,
      credentials: {
        accessKeyId: process.env.TEST_S3_ACCESS_KEY_ID ?? 'rustfsadmin',
        secretAccessKey: process.env.TEST_S3_SECRET_ACCESS_KEY ?? 'rustfsadmin',
      },
    });
    try {
      await client.send(new CreateBucketCommand({ Bucket: bucket }));
    } catch (error) {
      const name = (error as { name?: string })?.name;
      if (
        name !== 'BucketAlreadyOwnedByYou' &&
        name !== 'BucketAlreadyExists'
      ) {
        throw error;
      }
    } finally {
      client.destroy();
    }
  }
}
