import { Module } from '@nestjs/common';
import { AiModule } from '../ai/ai.module.js';
import { PrismaModule } from '../prisma/prisma.module.js';
import { StorageModule } from '../storage/storage.module.js';
import { CvParseProcessor } from './cv-parse.processor.js';
import { CvsRepository } from './cvs.repository.js';

/** Worker-only module registering `CvParseProcessor` (imported by `WorkerProcessorsModule`). */
@Module({
  imports: [PrismaModule, StorageModule, AiModule],
  providers: [CvsRepository, CvParseProcessor],
})
export class CvsWorkerModule {}
