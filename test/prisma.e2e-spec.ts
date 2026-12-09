import { Test } from '@nestjs/testing';
import { AppConfigModule } from '../src/config/config.module.js';
import { PrismaModule } from '../src/prisma/prisma.module.js';
import { PrismaService } from '../src/prisma/prisma.service.js';

// Needs a migrated database (`pnpm prisma:deploy`); skipped without one.
describe.runIf(process.env.HAS_DATABASE)('PrismaService (e2e)', () => {
  let prisma: PrismaService;
  let close: () => Promise<void>;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppConfigModule, PrismaModule],
    }).compile();
    await moduleRef.init();
    prisma = moduleRef.get(PrismaService);
    close = () => moduleRef.close();
  });

  afterAll(async () => {
    await close();
  });

  it('queries the database through the pg adapter', async () => {
    const rows = await prisma.$queryRaw<{ one: number }[]>`SELECT 1 AS one`;
    expect(rows).toEqual([{ one: 1 }]);
  });

  it('has the extensions of the first migration', async () => {
    const rows = await prisma.$queryRaw<{ extname: string }[]>`
      SELECT extname FROM pg_extension
      WHERE extname IN ('citext', 'pg_trgm', 'vector')
      ORDER BY extname`;
    expect(rows.map((r) => r.extname)).toEqual(['citext', 'pg_trgm', 'vector']);
  });

  it('compares citext case-insensitively and computes vector distance', async () => {
    const [row] = await prisma.$queryRaw<{ same: boolean; distance: number }[]>`
      SELECT 'An@Example.com'::citext = 'an@example.com'::citext AS same,
             '[1,0]'::vector <=> '[0,1]'::vector AS distance`;
    expect(row).toEqual({ same: true, distance: 1 });
  });
});
