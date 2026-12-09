import { PrismaPg } from '@prisma/adapter-pg';
import { z } from 'zod';
import { envSchema } from '../config/env.schema.js';
import { PrismaClient } from '../generated/prisma/client.js';
import { seedAdmin, seedAdminSchema } from './seed-admin.js';

/**
 * `pnpm prisma:seed` (after `pnpm build`): creates the admin account from
 * SEED_ADMIN_* variables. Runs from dist/, so the production image can seed
 * too. Run after `prisma migrate deploy`.
 */
async function main(): Promise<void> {
  try {
    process.loadEnvFile();
  } catch {
    // No .env file: variables come from the environment.
  }

  const parsed = envSchema
    .pick({ DATABASE_URL: true })
    .extend(seedAdminSchema.shape)
    .safeParse(process.env);
  if (!parsed.success) {
    console.error(
      `Biến môi trường không hợp lệ:\n${z.prettifyError(parsed.error)}`,
    );
    process.exitCode = 1;
    return;
  }

  const prisma = new PrismaClient({
    adapter: new PrismaPg({ connectionString: parsed.data.DATABASE_URL }),
  });
  try {
    const { id, created } = await seedAdmin(prisma, parsed.data);
    console.log(
      created
        ? `Đã tạo admin ${parsed.data.SEED_ADMIN_EMAIL} (${id})`
        : `Admin ${parsed.data.SEED_ADMIN_EMAIL} đã có, giữ nguyên (${id})`,
    );
  } finally {
    await prisma.$disconnect();
  }
}

await main();
