import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../src/generated/prisma/client.js';

/**
 * Runs before each e2e file (setupFiles): empties every table of the test
 * database except Prisma's migration history, so a file never sees rows left
 * by another file or an earlier run (test-plan.md section 3.2). Tables are
 * listed from the catalog, so new migrations need no change here.
 */
beforeAll(async () => {
  if (!process.env.HAS_DATABASE) {
    return;
  }
  const prisma = new PrismaClient({
    adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
  });
  try {
    const tables = await prisma.$queryRaw<{ name: string }[]>`
      SELECT quote_ident(tablename) AS name FROM pg_tables
      WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'`;
    if (tables.length > 0) {
      await prisma.$executeRawUnsafe(
        `TRUNCATE ${tables.map((t) => t.name).join(', ')} CASCADE`,
      );
    }
  } finally {
    await prisma.$disconnect();
  }
});
