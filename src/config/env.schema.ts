import { z } from 'zod';

/**
 * Environment variables the app reads. Validated once at startup by
 * `ConfigModule`: a missing or malformed value stops the app before it
 * listens (architecture.md section 7). Add a variable here and to
 * `.env.example` together.
 */
export const envSchema = z.object({
  NODE_ENV: z
    .enum(['development', 'test', 'production'])
    .default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  LOG_LEVEL: z
    .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
    .default('info'),
});

export type Env = z.infer<typeof envSchema>;
