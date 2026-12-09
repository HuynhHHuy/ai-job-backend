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
  REDIS_URL: z
    .string()
    .regex(/^rediss?:\/\//, 'Phải là chuỗi kết nối redis://'),
  // Signs access tokens (HS256). At least 32 bytes (NFR-06): generate with
  // `openssl rand -base64 32`; never pad or hash a shorter one.
  JWT_SECRET: z
    .string()
    .refine(
      (value) => Buffer.byteLength(value, 'utf8') >= 32,
      'Cần ít nhất 32 byte',
    ),
  // Web origins allowed by CORS and by the Origin check of the cookie
  // endpoints (NFR-10), comma-separated: `https://app.example.com`.
  WEB_ORIGINS: z
    .string()
    .default('http://localhost:3001')
    .transform((value) =>
      value
        .split(',')
        .map((origin) => origin.trim())
        .filter(Boolean),
    )
    .pipe(z.array(z.url({ protocol: /^https?$/ })).min(1)),
  // Reverse proxies in front of the API (Caddy in production: 1). Express
  // then reads the client IP from X-Forwarded-For, which the login rate
  // limit keys on. Keep 0 when nothing sits in front, or clients could
  // forge their IP.
  TRUST_PROXY_HOPS: z.coerce.number().int().min(0).max(5).default(0),
});

export type Env = z.infer<typeof envSchema>;
