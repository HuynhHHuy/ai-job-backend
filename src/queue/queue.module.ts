import { BullModule } from '@nestjs/bullmq';
import { Global, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../config/env.schema.js';
import {
  DEFAULT_JOB_OPTIONS,
  parseBullConnection,
  QUEUE_NAMES,
} from './queue.constants.js';

const ALL_QUEUES = Object.values(QUEUE_NAMES).map((name) => ({ name }));

/**
 * Global BullMQ wiring shared by both the API (`AppModule`) and the standalone
 * worker (`WorkerModule`) per ADR-002.
 */
@Global()
@Module({
  imports: [
    BullModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) => ({
        connection: parseBullConnection(
          config.get('REDIS_URL', { infer: true }),
        ),
        defaultJobOptions: DEFAULT_JOB_OPTIONS,
      }),
    }),
    BullModule.registerQueue(...ALL_QUEUES),
  ],
  exports: [BullModule],
})
export class QueueModule {}
