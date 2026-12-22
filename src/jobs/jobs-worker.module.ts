import { Module } from '@nestjs/common';
import { AiModule } from '../ai/ai.module.js';
import { PrismaModule } from '../prisma/prisma.module.js';
import { JobEmbedProcessor } from './job-embed.processor.js';
import { JobsRepository } from './jobs.repository.js';

/** Worker-only module registering `JobEmbedProcessor`. */
@Module({
  imports: [PrismaModule, AiModule],
  providers: [JobsRepository, JobEmbedProcessor],
})
export class JobsWorkerModule {}
