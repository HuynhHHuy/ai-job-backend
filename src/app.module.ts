import './common/validation/zod-locale.js';
import { Module } from '@nestjs/common';
import { APP_FILTER, APP_PIPE } from '@nestjs/core';
import { ApplicationsModule } from './applications/applications.module.js';
import { AuthModule } from './auth/auth.module.js';
import { CompaniesModule } from './companies/companies.module.js';
import { CvsModule } from './cvs/cvs.module.js';
import { HttpErrorFilter } from './common/errors/http-error.filter.js';
import { SchemaValidationPipe } from './common/validation/schema-validation.pipe.js';
import { AppConfigModule } from './config/config.module.js';
import { HealthModule } from './health/health.module.js';
import { JobsModule } from './jobs/jobs.module.js';
import { AppLoggerModule } from './logger/logger.module.js';
import { SearchModule } from './search/search.module.js';
import { UsersModule } from './users/users.module.js';

@Module({
  imports: [
    AppConfigModule,
    AppLoggerModule,
    HealthModule,
    AuthModule,
    UsersModule,
    CompaniesModule,
    JobsModule,
    SearchModule,
    CvsModule,
    ApplicationsModule,
  ],
  providers: [
    { provide: APP_FILTER, useClass: HttpErrorFilter },
    { provide: APP_PIPE, useClass: SchemaValidationPipe },
  ],
})
export class AppModule {}
