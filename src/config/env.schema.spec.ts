import { envSchema } from './env.schema.js';

describe('envSchema', () => {
  const DATABASE_URL = 'postgresql://u:p@localhost:5432/db';

  it('applies defaults when optional variables are missing', () => {
    expect(envSchema.parse({ DATABASE_URL })).toEqual({
      NODE_ENV: 'development',
      PORT: 3000,
      LOG_LEVEL: 'info',
      DATABASE_URL,
    });
  });

  it('coerces PORT from a string', () => {
    expect(envSchema.parse({ DATABASE_URL, PORT: '8080' }).PORT).toBe(8080);
  });

  it('requires DATABASE_URL to be a postgres connection string', () => {
    expect(envSchema.safeParse({}).success).toBe(false);
    expect(envSchema.safeParse({ DATABASE_URL: 'mysql://x' }).success).toBe(
      false,
    );
    expect(envSchema.safeParse({ DATABASE_URL: 'postgres://x' }).success).toBe(
      true,
    );
  });

  it.each([
    ['PORT', 'abc'],
    ['PORT', '70000'],
    ['NODE_ENV', 'staging'],
    ['LOG_LEVEL', 'verbose'],
  ])('rejects %s=%s', (key, value) => {
    expect(envSchema.safeParse({ DATABASE_URL, [key]: value }).success).toBe(
      false,
    );
  });
});
