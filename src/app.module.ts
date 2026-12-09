import './common/validation/zod-locale.js';
import { Module } from '@nestjs/common';
import { APP_FILTER, APP_PIPE } from '@nestjs/core';
import { HttpErrorFilter } from './common/errors/http-error.filter.js';
import { SchemaValidationPipe } from './common/validation/schema-validation.pipe.js';
import { AppConfigModule } from './config/config.module.js';
import { AppLoggerModule } from './logger/logger.module.js';

@Module({
  imports: [AppConfigModule, AppLoggerModule],
  providers: [
    { provide: APP_FILTER, useClass: HttpErrorFilter },
    { provide: APP_PIPE, useClass: SchemaValidationPipe },
  ],
})
export class AppModule {}
