import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { envSchema } from './env.schema.js';

/**
 * Loads `.env` (if present) and validates `process.env` with `envSchema`.
 * Read values with `ConfigService<Env, true>`: `config.get('PORT', { infer: true })`.
 */
@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      cache: true,
      validationSchema: envSchema,
    }),
  ],
})
export class AppConfigModule {}
