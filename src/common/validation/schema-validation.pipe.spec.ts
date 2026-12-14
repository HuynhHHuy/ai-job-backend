import '../validation/zod-locale.js';
import { z } from 'zod';
import { AppError } from '../errors/app-error.js';
import { SchemaValidationPipe } from './schema-validation.pipe.js';

describe('SchemaValidationPipe', () => {
  const pipe = new SchemaValidationPipe();

  async function errorOf(promise: Promise<unknown>): Promise<AppError> {
    const error: unknown = await promise.catch((e: unknown) => e);
    expect(error).toBeInstanceOf(AppError);
    return error as AppError;
  }

  it('returns the parsed value when it is valid', async () => {
    const schema = z.strictObject({ name: z.string().trim() });
    await expect(
      pipe.transform({ name: '  An ' }, { type: 'body', schema }),
    ).resolves.toEqual({ name: 'An' });
  });

  it('answers VALIDATION_ERROR with one detail per issue and nested paths', async () => {
    const schema = z.strictObject({
      skills: z.array(z.string().min(2)),
      salaryMin: z.number(),
    });
    const error = await errorOf(
      pipe.transform({ skills: ['ts', 'x'] }, { type: 'body', schema }),
    );

    expect(error.status).toBe(400);
    expect(error.code).toBe('VALIDATION_ERROR');
    expect(error.details.map((d) => d.field)).toEqual([
      'skills.1',
      'salaryMin',
    ]);
    expect(error.details[0].message).toMatch(/ký tự/); // Vietnamese locale
  });

  it('prefixes the parameter name for @Param and @Query values', async () => {
    const error = await errorOf(
      pipe.transform('abc', { type: 'param', data: 'id', schema: z.uuid() }),
    );
    expect(error.details).toEqual([
      { field: 'id', message: expect.any(String) },
    ]);
  });

  it('refuses NUL characters, which PostgreSQL cannot store', async () => {
    const schema = z.strictObject({
      q: z.string(),
      skills: z.array(z.string()),
    });
    const error = await errorOf(
      pipe.transform({ q: 'ok', skills: ['a\0'] }, { type: 'body', schema }),
    );
    expect(error.status).toBe(400);
    expect(error.details.map((d) => d.field)).toEqual(['skills']);
  });

  it('leaves parameters without a schema untouched', async () => {
    await expect(
      pipe.transform('raw', { type: 'query', data: 'q' }),
    ).resolves.toBe('raw');
  });
});
