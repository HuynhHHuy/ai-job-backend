import { envSchema } from './env.schema.js';

describe('envSchema', () => {
  const required = {
    DATABASE_URL: 'postgresql://u:p@localhost:5432/db',
    REDIS_URL: 'redis://localhost:6379',
    JWT_SECRET: 'x'.repeat(32),
    S3_ENDPOINT: 'http://localhost:9000',
    S3_ACCESS_KEY_ID: 'rustfsadmin',
    S3_SECRET_ACCESS_KEY: 'rustfsadmin',
  };

  it('applies defaults when optional variables are missing', () => {
    expect(envSchema.parse(required)).toEqual({
      ...required,
      NODE_ENV: 'development',
      PORT: 3000,
      LOG_LEVEL: 'info',
      WEB_ORIGINS: ['http://localhost:3001'],
      TRUST_PROXY_HOPS: 0,
      S3_REGION: 'us-east-1',
      S3_BUCKET: 'ai-job-cvs',
      S3_FORCE_PATH_STYLE: true,
      RUN_WORKER_IN_API: false,
      SMTP_HOST: '127.0.0.1',
      SMTP_PORT: 1025,
      MAIL_FROM: 'AI Job Platform <no-reply@aijob.local>',
      AI_PROVIDER: 'fake',
      FAKE_AI_MODE: 'normal',
      FAKE_AI_DELAY_MS: 1_500,
      GEMINI_MODEL: 'gemini-2.5-flash',
      GEMINI_EMBED_MODEL: 'gemini-embedding-001',
      AI_DAILY_LIMIT: 500,
    });
  });

  it('coerces PORT from a string', () => {
    expect(envSchema.parse({ ...required, PORT: '8080' }).PORT).toBe(8080);
  });

  it('requires DATABASE_URL to be a postgres connection string', () => {
    const { DATABASE_URL: _, ...rest } = required;
    expect(envSchema.safeParse(rest).success).toBe(false);
    expect(
      envSchema.safeParse({ ...rest, DATABASE_URL: 'mysql://x' }).success,
    ).toBe(false);
    expect(
      envSchema.safeParse({ ...rest, DATABASE_URL: 'postgres://x' }).success,
    ).toBe(true);
  });

  it('requires a JWT_SECRET of at least 32 bytes (NFR-06)', () => {
    expect(
      envSchema.safeParse({ ...required, JWT_SECRET: 'x'.repeat(31) }).success,
    ).toBe(false);
    // Counted in bytes: 16 two-byte characters are enough.
    expect(
      envSchema.safeParse({ ...required, JWT_SECRET: 'ă'.repeat(16) }).success,
    ).toBe(true);
  });

  it('splits WEB_ORIGINS on commas', () => {
    expect(
      envSchema.parse({
        ...required,
        WEB_ORIGINS: 'https://app.example.com, http://localhost:3001',
      }).WEB_ORIGINS,
    ).toEqual(['https://app.example.com', 'http://localhost:3001']);
  });

  it.each([
    ['PORT', 'abc'],
    ['PORT', '70000'],
    ['NODE_ENV', 'staging'],
    ['LOG_LEVEL', 'verbose'],
    ['REDIS_URL', 'localhost:6379'],
    ['WEB_ORIGINS', 'app.example.com'],
    ['WEB_ORIGINS', ''],
    ['TRUST_PROXY_HOPS', '-1'],
    ['S3_ENDPOINT', 'not-a-url'],
    ['S3_FORCE_PATH_STYLE', 'yes'],
    ['RUN_WORKER_IN_API', 'yes'],
    ['AI_PROVIDER', 'openai'],
    ['AI_PROVIDER', 'gemini'],
    ['FAKE_AI_MODE', 'broken'],
  ])('rejects %s=%s', (key, value) => {
    expect(envSchema.safeParse({ ...required, [key]: value }).success).toBe(
      false,
    );
  });
});
