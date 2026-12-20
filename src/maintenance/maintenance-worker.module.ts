import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module.js';
import { RedisModule } from '../redis/redis.module.js';
import { MaintenanceProcessor } from './maintenance.processor.js';

/** Worker-only module registering `MaintenanceProcessor` (imported by `WorkerProcessorsModule`). */
@Module({
  imports: [PrismaModule, RedisModule],
  providers: [MaintenanceProcessor],
})
export class MaintenanceWorkerModule {}
