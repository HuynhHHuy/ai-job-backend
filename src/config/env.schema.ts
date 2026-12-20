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
  // S3-compatible object storage: RustFS locally (ADR-008), Cloudflare R2 in production.
  S3_ENDPOINT: z.url({ protocol: /^https?$/ }),
  S3_REGION: z.string().min(1).default('us-east-1'),
  S3_BUCKET: z.string().min(1).default('ai-job-cvs'),
  S3_ACCESS_KEY_ID: z.string().min(1),
  S3_SECRET_ACCESS_KEY: z.string().min(1),
  S3_FORCE_PATH_STYLE: z
    .enum(['true', 'false'])
    .default('true')
    .transform((value) => value === 'true'),
  // Run BullMQ worker processors inside the API process for local dev (ADR-002).
  // Keep false in production where `dist/worker.js` runs as a separate service.
  RUN_WORKER_IN_API: z
    .enum(['true', 'false'])
    .default('false')
    .transform((value) => value === 'true'),
  // Outbound email: Mailpit locally (ai-job-infra), Resend SMTP/API in production (S3-06).
  SMTP_HOST: z.string().min(1).default('127.0.0.1'),
  SMTP_PORT: z.coerce.number().int().min(1).max(65535).default(1025),
  MAIL_FROM: z
    .string()
    .min(1)
    .default('AI Job Platform <no-reply@aijob.local>'),
  // AI provider selection and deterministic fake modes for dev/test (S4-01, NFR-14).
  AI_PROVIDER: z.enum(['fake', 'gemini']).default('fake'),
  FAKE_AI_MODE: z
    .enum(['normal', 'slow', 'error', 'invalid_schema'])
    .default('normal'),
  FAKE_AI_DELAY_MS: z.coerce.number().int().min(0).max(30_000).default(1_500),
  // Gemini API settings (required only when AI_PROVIDER=gemini, S4-02).
  GEMINI_API_KEY: z.string().min(1).optional(),
  GEMINI_MODEL: z.string().min(1).default('gemini-2.5-flash'),
  GEMINI_EMBED_MODEL: z.string().min(1).default('gemini-embedding-001'),
  // Hard cap on live (non-cached) LLM/embedding calls per VN day (NFR-17).
  AI_DAILY_LIMIT: z.coerce.number().int().min(1).max(100_000).default(500),
}).superRefine((env, ctx) => {
  if (env.AI_PROVIDER === 'gemini' && !env.GEMINI_API_KEY?.trim()) {
    ctx.addIssue({
      code: 'custom',
      path: ['GEMINI_API_KEY'],
      message: 'Bắt buộc khi AI_PROVIDER=gemini',
    });
  }
});

export type Env = z.infer<typeof envSchema>;
