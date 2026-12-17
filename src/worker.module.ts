import { Module } from '@nestjs/common';
import { AppConfigModule } from './config/config.module.js';
import { AppLoggerModule } from './logger/logger.module.js';
import { NotificationsWorkerModule } from './notifications/notifications-worker.module.js';
import { QueueModule } from './queue/queue.module.js';

/**
 * Aggregates all BullMQ `@Processor` providers. Imported by `WorkerModule`
 * (standalone process) and conditionally by `AppModule` when
 * `RUN_WORKER_IN_API=true` (ADR-002).
 */
@Module({
  imports: [NotificationsWorkerModule],
})
export class WorkerProcessorsModule {}

/** Root module for the standalone worker entrypoint (`src/worker.ts`). */
@Module({
  imports: [
    AppConfigModule,
    AppLoggerModule,
    QueueModule,
    WorkerProcessorsModule,
  ],
})
export class WorkerModule {}
