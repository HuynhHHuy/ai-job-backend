import { defineConfig } from 'prisma/config';

// The Prisma CLI does not read .env on its own. Load it when present (local
// development); CI and production pass DATABASE_URL in the environment.
try {
  process.loadEnvFile();
} catch {
  // No .env file.
}

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: { path: 'prisma/migrations' },
  // `prisma generate` needs no database, so a missing URL only fails the
  // commands that connect (migrate, studio).
  datasource: { url: process.env.DATABASE_URL },
});
