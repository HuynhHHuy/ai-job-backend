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
  DATABASE_URL: z
    .string()
    .regex(/^postgres(ql)?:\/\//, 'Phải là chuỗi kết nối postgresql://'),
  // Signs access tokens (HS256). At least 32 bytes (NFR-06): generate with
  // `openssl rand -base64 32`; never pad or hash a shorter one.
  JWT_SECRET: z
    .string()
    .refine(
      (value) => Buffer.byteLength(value, 'utf8') >= 32,
      'Cần ít nhất 32 byte',
    ),
});

export type Env = z.infer<typeof envSchema>;
