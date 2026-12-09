import { Injectable, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaPg } from '@prisma/adapter-pg';
import type { Env } from '../config/env.schema.js';
import { PrismaClient } from '../generated/prisma/client.js';

/**
 * The app's single Prisma Client (one connection pool per process), through
 * the `pg` driver adapter that Prisma 7 requires.
 *
 * It connects on the first query rather than at startup, so the API still
 * boots, and `/health` still answers, while the database is down;
 * `/health/ready` reports it (S0-09). Only repositories inject it
 * (architecture.md section 3.2).
 */
@Injectable()
export class PrismaService extends PrismaClient implements OnModuleDestroy {
  constructor(config: ConfigService<Env, true>) {
    super({
      adapter: new PrismaPg({
        connectionString: config.get('DATABASE_URL', { infer: true }),
      }),
    });
  }

  async onModuleDestroy(): Promise<void> {
    await this.$disconnect();
  }
}
