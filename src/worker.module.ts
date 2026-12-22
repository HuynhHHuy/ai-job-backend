import { type DynamicModule, Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { ApplicationsWorkerModule } from './applications/applications-worker.module.js';
import { AppConfigModule } from './config/config.module.js';
import { CvsWorkerModule } from './cvs/cvs-worker.module.js';
import { JobsWorkerModule } from './jobs/jobs-worker.module.js';
import { AppLoggerModule } from './logger/logger.module.js';
import { MaintenanceWorkerModule } from './maintenance/maintenance-worker.module.js';
import { NotificationsWorkerModule } from './notifications/notifications-worker.module.js';
import { QueueModule } from './queue/queue.module.js';

const PROCESSOR_MODULES = [
  NotificationsWorkerModule,
  CvsWorkerModule,
  ApplicationsWorkerModule,
  JobsWorkerModule,
  MaintenanceWorkerModule,
];

/**
 * Aggregates all BullMQ `@Processor` modules. Kept empty in `@Module({})` so
 * `forRootIfEnabled()` does not inherit static imports when disabled (ADR-002).
 */
@Module({})
export class WorkerProcessorsModule {
  /** Unconditionally registers all processors (used by standalone `WorkerModule`). */
  static forWorker(): DynamicModule {
    return {
      module: WorkerProcessorsModule,
      imports: PROCESSOR_MODULES,
    };
  }

  /**
   * Awaits `ConfigModule.envVariablesLoaded` so `RUN_WORKER_IN_API=true` in
   * `.env` is visible before deciding whether to register processors in API.
   */
  static async forRootIfEnabled(): Promise<DynamicModule> {
    await ConfigModule.envVariablesLoaded;
    return {
      module: WorkerProcessorsModule,
      imports:
        process.env.RUN_WORKER_IN_API === 'true' ? PROCESSOR_MODULES : [],
    };
  }
}

/** Root module for the standalone worker entrypoint (`src/worker.ts`). */
@Module({
  imports: [
    AppConfigModule,
    AppLoggerModule,
    QueueModule,
    WorkerProcessorsModule.forWorker(),
  ],
})
export class WorkerModule {}
