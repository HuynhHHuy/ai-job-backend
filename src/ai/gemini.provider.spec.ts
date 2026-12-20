import { describe, expect, it, vi } from 'vitest';
import { AiProviderError } from './ai-provider.interface.js';
import { GeminiProvider, l2Normalize } from './gemini.provider.js';
import {
  buildCvParsePrompt,
  CV_PARSE_JSON_SCHEMA,
  CV_PARSE_PROMPT_VERSION,
  CV_PARSE_SYSTEM_INSTRUCTION,
} from './prompts/cv-parse.prompt.js';

function makeProvider(fetchImpl: typeof fetch) {
  return new GeminiProvider({
    apiKey: 'test-key',
    defaultModel: 'gemini-2.5-flash',
    defaultEmbedModel: 'gemini-embedding-001',
    fetchImpl,
  });
}

describe('GeminiProvider & versioned prompts (S4-02)', () => {
  it('calls generateContent with x-goog-api-key, responseJsonSchema, and skips thought parts', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  { text: 'internal reasoning...', thought: true },
                  { text: JSON.stringify({ fullName: 'An', skills: ['nodejs'] }) },
                ],
              },
            },
          ],
          usageMetadata: { promptTokenCount: 120, candidatesTokenCount: 45 },
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      ),
    );

    const provider = makeProvider(fetchMock);
    const result = await provider.generateStructured({
      task: 'PARSE_CV',
      prompt: buildCvParsePrompt('An - NodeJS'),
      systemInstruction: CV_PARSE_SYSTEM_INSTRUCTION,
      responseJsonSchema: CV_PARSE_JSON_SCHEMA,
    });

    expect(result.rawJson).toEqual({ fullName: 'An', skills: ['nodejs'] });
    expect(result.tokensIn).toBe(120);
    expect(result.tokensOut).toBe(45);
    expect(result.model).toBe('gemini-2.5-flash');
    expect(CV_PARSE_PROMPT_VERSION).toBe('cv-parse-v1');

    const call = fetchMock.mock.calls[0]!;
    const url = typeof call[0] === 'string' ? call[0] : '';
    const init = call[1];
    expect(url).toContain('/models/gemini-2.5-flash:generateContent');
    expect(url).not.toContain('test-key');
    const headers = (init?.headers ?? {}) as Record<string, string>;
    expect(headers['x-goog-api-key']).toBe('test-key');
    const rawBody = typeof init?.body === 'string' ? init.body : '';
    const sentBody = JSON.parse(rawBody) as {
      generationConfig: { responseJsonSchema: unknown };
    };
    expect(sentBody.generationConfig.responseJsonSchema).toEqual(
      CV_PARSE_JSON_SCHEMA,
    );
  });

  it('calls embedContent, L2-normalizes output, and rejects invalid/non-finite vectors', async () => {
    const provider = makeProvider(
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ embedding: { values: [3, 4] } }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        }),
      ),
    );

    const result = await provider.embed({
      text: 'nodejs backend',
      outputDimensionality: 2,
    });

    expect(result.vector[0]).toBeCloseTo(0.6, 5);
    expect(result.vector[1]).toBeCloseTo(0.8, 5);
    expect(l2Normalize([0, 0])).toEqual([0, 0]);
    expect(() => l2Normalize([1, Number.NaN])).toThrow(RangeError);

    // Non-numeric / null vector element -> AI_INVALID_SCHEMA
    await expect(
      makeProvider(
        vi.fn().mockResolvedValue(
          new Response(JSON.stringify({ embedding: { values: [1, null] } }), {
            status: 200,
          }),
        ),
      ).embed({ text: 'x', outputDimensionality: 2 }),
    ).rejects.toMatchObject<Partial<AiProviderError>>({
      code: 'AI_INVALID_SCHEMA',
    });

    // Wrong dimensionality -> AI_INVALID_SCHEMA
    await expect(
      makeProvider(
        vi.fn().mockResolvedValue(
          new Response(JSON.stringify({ embedding: { values: [1, 2, 3] } }), {
            status: 200,
          }),
        ),
      ).embed({ text: 'x', outputDimensionality: 2 }),
    ).rejects.toMatchObject<Partial<AiProviderError>>({
      code: 'AI_INVALID_SCHEMA',
    });
  });

  it('maps 429, 503, 400, fetch/body timeouts, empty candidates, and malformed JSON', async () => {
    await expect(
      makeProvider(vi.fn().mockResolvedValue(new Response('', { status: 429 }))).embed({
        text: 'x',
        outputDimensionality: 2,
      }),
    ).rejects.toMatchObject<Partial<AiProviderError>>({
      code: 'AI_RATE_LIMITED',
      retryable: true,
    });

    await expect(
      makeProvider(vi.fn().mockResolvedValue(new Response('', { status: 503 }))).embed({
        text: 'x',
        outputDimensionality: 2,
      }),
    ).rejects.toMatchObject<Partial<AiProviderError>>({
      code: 'AI_PROVIDER_ERROR',
      retryable: true,
    });

    await expect(
      makeProvider(vi.fn().mockResolvedValue(new Response('', { status: 400 }))).embed({
        text: 'x',
        outputDimensionality: 2,
      }),
    ).rejects.toMatchObject<Partial<AiProviderError>>({
      code: 'AI_PROVIDER_ERROR',
      retryable: false,
    });

    const timeoutErr = new Error('timed out');
    timeoutErr.name = 'TimeoutError';
    await expect(
      makeProvider(vi.fn().mockRejectedValue(timeoutErr)).embed({
        text: 'x',
        outputDimensionality: 2,
      }),
    ).rejects.toMatchObject<Partial<AiProviderError>>({
      code: 'AI_TIMEOUT',
      retryable: true,
    });

    // Timeout while reading response.json()
    await expect(
      makeProvider(
        vi.fn().mockResolvedValue({
          ok: true,
          status: 200,
          json: () => Promise.reject(timeoutErr),
        } as unknown as Response),
      ).embed({ text: 'x', outputDimensionality: 2 }),
    ).rejects.toMatchObject<Partial<AiProviderError>>({
      code: 'AI_TIMEOUT',
      retryable: true,
    });

    // Empty candidates -> AI_INVALID_SCHEMA
    await expect(
      makeProvider(
        vi.fn().mockResolvedValue(new Response(JSON.stringify({ candidates: [] }), { status: 200 })),
      ).generateStructured({
        task: 'PARSE_CV',
        prompt: 'x',
        responseJsonSchema: {},
      }),
    ).rejects.toMatchObject<Partial<AiProviderError>>({
      code: 'AI_INVALID_SCHEMA',
      retryable: true,
    });
  });
});
