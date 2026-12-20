import { describe, expect, it } from 'vitest';
import { AiProviderError } from './ai-provider.interface.js';
import { FakeAiProvider } from './fake-ai.provider.js';

describe('FakeAiProvider (S4-01)', () => {
  it('returns valid structured payloads for PARSE_CV, MATCH, SUGGEST in normal mode', async () => {
    const provider = new FakeAiProvider(undefined, { mode: 'normal' });

    const parsed = await provider.generateStructured({
      task: 'PARSE_CV',
      prompt: 'CV text',
      responseJsonSchema: {},
    });
    expect(parsed.rawJson).toMatchObject({
      fullName: expect.any(String),
      skills: expect.arrayContaining(['nodejs']),
    });

    const match = await provider.generateStructured({
      task: 'MATCH',
      prompt: 'Match text',
      responseJsonSchema: {},
    });
    expect(match.rawJson).toMatchObject({
      score: expect.any(Number),
      subScores: expect.any(Object),
    });

    const suggest = await provider.generateStructured({
      task: 'SUGGEST',
      prompt: 'Suggest text',
      responseJsonSchema: {},
    });
    expect(suggest.rawJson).toMatchObject({
      highlightSkills: expect.any(Array),
      rewrites: expect.any(Array),
      gaps: expect.any(Array),
    });
  });

  it('produces deterministic L2-normalized 768-dim vectors in normal mode', async () => {
    const provider = new FakeAiProvider(undefined, { mode: 'normal' });
    const a = await provider.embed({ text: 'backend nodejs postgres' });
    const b = await provider.embed({ text: 'backend nodejs postgres' });
    const c = await provider.embed({ text: 'frontend react css' });

    expect(a.vector).toHaveLength(768);
    expect(a.vector).toEqual(b.vector);
    expect(a.vector).not.toEqual(c.vector);
    expect(Math.hypot(...a.vector)).toBeCloseTo(1, 5);
  });

  it('simulates slow responses and throws AI_TIMEOUT when timeoutMs is exceeded', async () => {
    const provider = new FakeAiProvider(undefined, {
      mode: 'slow',
      delayMs: 30,
    });
    const ok = await provider.embed({ text: 'ok', timeoutMs: 200 });
    expect(ok.vector).toHaveLength(768);
    expect(ok.latencyMs).toBeGreaterThanOrEqual(20);

    await expect(
      provider.generateStructured({
        task: 'PARSE_CV',
        prompt: 'slow',
        responseJsonSchema: {},
        timeoutMs: 5,
      }),
    ).rejects.toMatchObject<Partial<AiProviderError>>({
      code: 'AI_TIMEOUT',
      retryable: true,
    });
  });

  it('throws retryable AI_PROVIDER_ERROR in error mode', async () => {
    const provider = new FakeAiProvider(undefined, { mode: 'error' });

    await expect(
      provider.generateStructured({
        task: 'PARSE_CV',
        prompt: 'err',
        responseJsonSchema: {},
      }),
    ).rejects.toMatchObject<Partial<AiProviderError>>({
      code: 'AI_PROVIDER_ERROR',
      retryable: true,
    });

    await expect(provider.embed({ text: 'err' })).rejects.toMatchObject<
      Partial<AiProviderError>
    >({
      code: 'AI_PROVIDER_ERROR',
      retryable: true,
    });
  });

  it('returns malformed payloads in invalid_schema mode', async () => {
    const provider = new FakeAiProvider(undefined, { mode: 'invalid_schema' });

    const res = await provider.generateStructured({
      task: 'PARSE_CV',
      prompt: 'bad',
      responseJsonSchema: {},
    });
    expect(res.rawJson).toEqual({ invalid: true, skills: 'not-an-array' });

    const emb = await provider.embed({ text: 'bad' });
    expect(emb.vector).toEqual([]);
  });

  it('rejects invalid timeoutMs, outputDimensionality, and mode', async () => {
    const provider = new FakeAiProvider(undefined, { mode: 'normal' });
    await expect(
      provider.embed({ text: 'x', timeoutMs: 0 }),
    ).rejects.toMatchObject<Partial<AiProviderError>>({
      code: 'AI_TIMEOUT',
    });
    await expect(
      provider.embed({ text: 'x', outputDimensionality: 0 }),
    ).rejects.toThrow(RangeError);
    await expect(
      provider.embed({ text: 'x', outputDimensionality: -5 }),
    ).rejects.toThrow(RangeError);
    expect(
      () =>
        new FakeAiProvider(undefined, {
          mode: 'unknown' as unknown as 'normal',
        }),
    ).toThrow(RangeError);
  });
});
