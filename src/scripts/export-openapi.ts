import { writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import type { NestExpressApplication } from '@nestjs/platform-express';

/**
 * `pnpm openapi:export` (after `pnpm build`): writes the OpenAPI document to
 * `openapi.json` at the repo root, the file the frontend generates its client
 * from (ADR-014). CI runs it and fails when the committed file differs
 * (S1-02, NFR-15).
 *
 * The app is created but never listens and the database is never reached
 * (it connects on the first query), so a placeholder stands in for
 * DATABASE_URL when it isn't set (CI has none). Variables are set before
 * AppModule is imported, because ConfigModule validates them then.
 */
process.env.DATABASE_URL ??= 'postgresql://placeholder@localhost:1/none';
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
