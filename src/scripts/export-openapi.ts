import { writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import type { NestExpressApplication } from '@nestjs/platform-express';

/**
 * `pnpm openapi:export` (after `pnpm build`): writes the OpenAPI document to
 * `openapi.json` at the repo root, the file the frontend generates its client
 * from (ADR-014). CI runs it and fails when the committed file differs
 * (S1-02, NFR-15).
 *
 * The app is created but never listens: the database and Redis are never
 * reached (both connect on the first query) and no token is signed, so
 * placeholders stand in for the required variables that aren't set (CI has
 * none). Variables are set before AppModule is imported, because
 * ConfigModule validates them then.
 */
process.env.DATABASE_URL ??= 'postgresql://placeholder@localhost:1/none';
process.env.REDIS_URL ??= 'redis://localhost:1';
// Not a secret: 32+ bytes only to pass validation; nothing is signed with it.
process.env.JWT_SECRET ??= 'placeholder-'.repeat(4);
process.env.S3_ENDPOINT ??= 'http://localhost:1';
process.env.S3_ACCESS_KEY_ID ??= 'placeholder';
process.env.S3_SECRET_ACCESS_KEY ??= 'placeholder';
process.env.LOG_LEVEL = 'silent';

const { NestFactory } = await import('@nestjs/core');
const { AppModule } = await import('../app.module.js');
const { setupApp } = await import('../setup-app.js');
const { createOpenApiDocument } = await import('../openapi.js');

const app = await NestFactory.create<NestExpressApplication>(AppModule, {
  logger: false,
});
try {
  setupApp(app);
  const document = createOpenApiDocument(app);
  const file = resolve(process.argv[2] ?? 'openapi.json');
  await writeFile(file, `${JSON.stringify(document, null, 2)}\n`);
  console.log(`Đã ghi ${file}`);
} finally {
  await app.close();
}
