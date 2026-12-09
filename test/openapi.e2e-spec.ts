import { readFile } from 'node:fs/promises';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { AppModule } from '../src/app.module.js';
import { createOpenApiDocument } from '../src/openapi.js';
import { setupApp } from '../src/setup-app.js';

// The committed openapi.json is the contract the frontend generates its
// client from (ADR-014): it must match the routes in code (S1-02, NFR-15).
// CI also regenerates it with `pnpm openapi:export`.
describe('openapi.json', () => {
  let app: NestExpressApplication;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication<NestExpressApplication>();
    setupApp(app);
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('matches the document built from the code', async () => {
    const committed: unknown = JSON.parse(
      await readFile(new URL('../openapi.json', import.meta.url), 'utf8'),
    );

    expect(
      committed,
      'openapi.json chưa cập nhật: chạy `pnpm build && pnpm openapi:export` rồi commit',
    ).toEqual(JSON.parse(JSON.stringify(createOpenApiDocument(app))));
  });
});
