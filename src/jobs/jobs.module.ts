import { Module } from '@nestjs/common';
import { CompaniesModule } from '../companies/companies.module.js';
import { PrismaModule } from '../prisma/prisma.module.js';
import { JobsController } from './jobs.controller.js';
import { JobsRepository } from './jobs.repository.js';
import { JobsService } from './jobs.service.js';
import { MyJobsController } from './my-jobs.controller.js';

@Module({
  imports: [PrismaModule, CompaniesModule],
  controllers: [JobsController, MyJobsController],
  providers: [JobsService, JobsRepository],
  exports: [JobsRepository],
})
export class JobsModule {}
