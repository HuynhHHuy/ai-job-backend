import { Module } from '@nestjs/common';
import { TerminusModule } from '@nestjs/terminus';
import { PrismaModule } from '../prisma/prisma.module.js';
import { RedisModule } from '../redis/redis.module.js';
import { StorageModule } from '../storage/storage.module.js';
import { HealthController } from './health.controller.js';

@Module({
  // JSON error logs, like the rest of the app's pino output.
  imports: [
    TerminusModule.forRoot({ errorLogStyle: 'json' }),
    PrismaModule,
    RedisModule,
    StorageModule,
  ],
  controllers: [HealthController],
})
export class HealthModule {}
