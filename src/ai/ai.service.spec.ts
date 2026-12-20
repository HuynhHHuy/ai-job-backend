import type { ConfigService } from '@nestjs/config';
import { describe, expect, it, vi } from 'vitest';
import type { Env } from '../config/env.schema.js';
import { AiProviderError } from './ai-provider.interface.js';
import type { AiRepository } from './ai.repository.js';
import { AiService } from './ai.service.js';
import { FakeAiProvider } from './fake-ai.provider.js';
import { redactPii } from './pii-redactor.js';
import {
  CV_PARSE_JSON_SCHEMA,
  CV_PARSE_PROMPT_VERSION,
  cvParseLlmOutputSchema,
} from './prompts/cv-parse.prompt.js';

function makeConfig(overrides: Partial<Env> = {}) {
  const values: Record<string, unknown> = {
    AI_PROVIDER: 'fake',
    GEMINI_MODEL: 'gemini-2.5-flash',
    GEMINI_EMBED_MODEL: 'gemini-embedding-001',
    AI_DAILY_LIMIT: 500,
    ...overrides,
  };
  return {
    get: (key: string) => values[key],
  } as unknown as ConfigService<Env, true>;
}

function makeHarness(
  mode: 'normal' | 'error' | 'invalid_schema' = 'normal',
  dailyLimit = 500,
) {
  const provider = new FakeAiProvider(undefined, { mode });
  const generateSpy = vi.spyOn(provider, 'generateStructured');
  const embedSpy = vi.spyOn(provider, 'embed');
  const repo = {
    findCache: vi.fn<AiRepository['findCache']>().mockResolvedValue(null),
    upsertCache: vi.fn<AiRepository['upsertCache']>().mockResolvedValue(undefined),
    recordCall: vi.fn<AiRepository['recordCall']>().mockResolvedValue(undefined),
    countLiveCallsSince: vi
      .fn<AiRepository['countLiveCallsSince']>()
      .mockResolvedValue(0),
  };
  const service = new AiService(
    provider,
    repo as unknown as AiRepository,
    makeConfig({ AI_DAILY_LIMIT: dailyLimit }),
  );
  return { service, repo, generateSpy, embedSpy };
}

describe('redactPii & AiService (S4-03)', () => {
  it('redacts emails and phone numbers while preserving years, dates, and currency', () => {
    const input =
      'Nguyễn An · an.nguyen@example.com · (+84) 912 345 678 · 0987.654.321\n2020\n2021\n2022 · 2020.01-2024.06 · 100.000.000 VND';
    const out = redactPii(input);
    expect(out).not.toContain('an.nguyen@example.com');
    expect(out).not.toContain('912 345 678');
    expect(out).not.toContain('0987.654.321');
    expect(out).toContain('[EMAIL]');
    expect(out).toContain('[PHONE]');
    expect(out).toContain('2020\n2021\n2022');
    expect(out).toContain('2020.01-2024.06');
    expect(out).toContain('100.000.000');
  });

  it('redacts PII before calling provider, caches validated output, and records ai_calls', async () => {
    const { service, repo, generateSpy } = makeHarness('normal');
    const res = await service.runStructured({
      task: 'PARSE_CV',
      prompt: 'Email: secret@mail.vn Phone: 0901234567 Skills: NodeJS',
      schema: cvParseLlmOutputSchema,
      responseJsonSchema: CV_PARSE_JSON_SCHEMA,
      promptVersion: CV_PARSE_PROMPT_VERSION,
      userId: 'user-1',
    });

    expect(res.cacheHit).toBe(false);
    expect(res.data.skills).toContain('nodejs');
    expect(generateSpy.mock.calls[0]?.[0].prompt).not.toContain('secret@mail.vn');
    expect(generateSpy.mock.calls[0]?.[0].prompt).not.toContain('0901234567');
    expect(repo.upsertCache).toHaveBeenCalledOnce();
    expect(repo.recordCall).toHaveBeenCalledWith(
      expect.objectContaining({
        task: 'PARSE_CV',
        cacheHit: false,
        success: true,
        userId: 'user-1',
      }),
    );
  });

  it('serves valid ai_cache hits without calling provider or checking daily limit', async () => {
    const { service, repo, generateSpy } = makeHarness('normal', 1);
    repo.countLiveCallsSince.mockResolvedValue(999);
    const cachedOutput = {
      fullName: 'Cached User',
      summary: null,
      skills: ['typescript'],
      experiences: [],
      education: [],
      certifications: [],
      languages: [],
      totalYearsExperience: 2,
    };
    repo.findCache.mockResolvedValue(cachedOutput);

    const res = await service.runStructured({
      task: 'PARSE_CV',
      prompt: 'anything',
      schema: cvParseLlmOutputSchema,
      responseJsonSchema: CV_PARSE_JSON_SCHEMA,
      promptVersion: CV_PARSE_PROMPT_VERSION,
    });

    expect(res.cacheHit).toBe(true);
    expect(res.data.fullName).toBe('Cached User');
    expect(generateSpy).not.toHaveBeenCalled();
    expect(repo.countLiveCallsSince).not.toHaveBeenCalled();
    expect(repo.recordCall).toHaveBeenCalledWith(
      expect.objectContaining({ cacheHit: true, success: true }),
    );
  });

  it('enforces AI_DAILY_LIMIT and blocks live calls with non-retryable AI_RATE_LIMITED', async () => {
    const { service, repo, generateSpy } = makeHarness('normal', 10);
    repo.countLiveCallsSince.mockResolvedValue(10);

    await expect(
      service.runStructured({
        task: 'PARSE_CV',
        prompt: 'cv text',
        schema: cvParseLlmOutputSchema,
        responseJsonSchema: CV_PARSE_JSON_SCHEMA,
        promptVersion: CV_PARSE_PROMPT_VERSION,
      }),
    ).rejects.toMatchObject<Partial<AiProviderError>>({
      code: 'AI_RATE_LIMITED',
      retryable: false,
    });
    expect(generateSpy).not.toHaveBeenCalled();
    expect(repo.recordCall).toHaveBeenCalledWith(
      expect.objectContaining({
        success: false,
        errorCode: 'AI_DAILY_LIMIT_EXCEEDED',
      }),
    );
  });

  it('rejects schema-invalid LLM output and logs AI_INVALID_SCHEMA', async () => {
    const { service, repo } = makeHarness('invalid_schema');

    await expect(
      service.runStructured({
        task: 'PARSE_CV',
        prompt: 'cv text',
        schema: cvParseLlmOutputSchema,
        responseJsonSchema: CV_PARSE_JSON_SCHEMA,
        promptVersion: CV_PARSE_PROMPT_VERSION,
      }),
    ).rejects.toMatchObject<Partial<AiProviderError>>({
      code: 'AI_INVALID_SCHEMA',
      retryable: true,
    });
    expect(repo.upsertCache).not.toHaveBeenCalled();
    expect(repo.recordCall).toHaveBeenCalledWith(
      expect.objectContaining({
        success: false,
        errorCode: 'AI_INVALID_SCHEMA',
      }),
    );
  });

  it('embeds with PII redaction, caches vector, and serves cached vector', async () => {
    const { service, repo, embedSpy } = makeHarness('normal');
    const first = await service.embed({
      text: 'Contact me at me@test.vn - React Engineer',
      outputDimensionality: 8,
    });
    expect(first.cacheHit).toBe(false);
    expect(first.vector).toHaveLength(8);
    expect(embedSpy.mock.calls[0]?.[0].text).not.toContain('me@test.vn');
    expect(repo.upsertCache).toHaveBeenCalledOnce();

    repo.findCache.mockResolvedValue(first.vector);
    const second = await service.embed({
      text: 'Contact me at me@test.vn - React Engineer',
      outputDimensionality: 8,
    });
    expect(second.cacheHit).toBe(true);
    expect(embedSpy).toHaveBeenCalledTimes(1);
  });

  it('records provider-thrown errors (including AI_INVALID_SCHEMA) and falls back on corrupt cache', async () => {
    const { service, repo, generateSpy } = makeHarness('error');
    await expect(
      service.runStructured({
        task: 'PARSE_CV',
        prompt: 'x',
        schema: cvParseLlmOutputSchema,
        responseJsonSchema: CV_PARSE_JSON_SCHEMA,
        promptVersion: CV_PARSE_PROMPT_VERSION,
      }),
    ).rejects.toMatchObject<Partial<AiProviderError>>({
      code: 'AI_PROVIDER_ERROR',
    });
    expect(repo.recordCall).toHaveBeenCalledWith(
      expect.objectContaining({ success: false, errorCode: 'AI_PROVIDER_ERROR' }),
    );
    expect(repo.upsertCache).not.toHaveBeenCalled();

    // Provider throws AI_INVALID_SCHEMA directly (e.g. Gemini empty/non-JSON response)
    generateSpy.mockRejectedValueOnce(
      new AiProviderError('AI_INVALID_SCHEMA', 'empty', true),
    );
    await expect(
      service.runStructured({
        task: 'PARSE_CV',
        prompt: 'y',
        schema: cvParseLlmOutputSchema,
        responseJsonSchema: CV_PARSE_JSON_SCHEMA,
        promptVersion: CV_PARSE_PROMPT_VERSION,
      }),
    ).rejects.toMatchObject<Partial<AiProviderError>>({
      code: 'AI_INVALID_SCHEMA',
    });
    expect(repo.recordCall).toHaveBeenCalledTimes(2);
    expect(repo.recordCall).toHaveBeenLastCalledWith(
      expect.objectContaining({ success: false, errorCode: 'AI_INVALID_SCHEMA' }),
    );

    // Corrupt cache entry falls through to live provider and overwrites cache
    const normal = makeHarness('normal');
    normal.repo.findCache.mockResolvedValue({ broken: true });
    const recovered = await normal.service.runStructured({
      task: 'PARSE_CV',
      prompt: 'z',
      schema: cvParseLlmOutputSchema,
      responseJsonSchema: CV_PARSE_JSON_SCHEMA,
      promptVersion: CV_PARSE_PROMPT_VERSION,
    });
    expect(recovered.cacheHit).toBe(false);
    expect(normal.repo.upsertCache).toHaveBeenCalledOnce();
  });
});
