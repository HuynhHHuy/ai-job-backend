import { Module } from '@nestjs/common';
import { AiModule } from '../ai/ai.module.js';
import { PrismaModule } from '../prisma/prisma.module.js';
import { ApplicationScoreProcessor } from './application-score.processor.js';
import { ApplicationsRepository } from './applications.repository.js';

/** Worker-only module registering `ApplicationScoreProcessor`. */
@Module({
  imports: [PrismaModule, AiModule],
  providers: [ApplicationsRepository, ApplicationScoreProcessor],
})
export class ApplicationsWorkerModule {}
