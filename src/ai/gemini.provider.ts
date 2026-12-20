import {
  AiProviderError,
  type AiEmbedRequest,
  type AiEmbedResponse,
  type AiGenerateRequest,
  type AiGenerateResponse,
  type AiProvider,
} from './ai-provider.interface.js';

const GEMINI_API_BASE = 'https://generativelanguage.googleapis.com/v1beta';
const DEFAULT_TIMEOUT_MS = 30_000;
const DEFAULT_EMBED_DIM = 768;

export interface GeminiProviderOptions {
  apiKey: string;
  defaultModel: string;
  defaultEmbedModel: string;
  fetchImpl?: typeof globalThis.fetch;
}

/** L2-normalizes a finite numeric vector so cosine distance is well-behaved (erd.md 5). */
export function l2Normalize(vector: readonly number[]): number[] {
  if (vector.some((v) => typeof v !== 'number' || !Number.isFinite(v))) {
    throw new RangeError('Vector contains non-finite values');
  }
  const norm = Math.hypot(...vector);
  if (!Number.isFinite(norm) || norm === 0) {
    return vector.map(() => 0);
  }
  return vector.map((v) => v / norm);
}

interface GeminiGenerateApiBody {
  candidates?: Array<{
    content?: { parts?: Array<{ text?: string; thought?: boolean }> };
  }>;
  usageMetadata?: {
    promptTokenCount?: number;
    candidatesTokenCount?: number;
  };
}

interface GeminiEmbedApiBody {
  embedding?: { values?: unknown };
}

function isTimeoutError(error: unknown): boolean {
  return (
    error instanceof Error &&
    (error.name === 'TimeoutError' || error.name === 'AbortError')
  );
}

/**
 * Google Gemini REST provider for structured JSON output and 768-dim
 * embeddings (S4-02, NFR-14). Uses native `fetch` + `AbortSignal.timeout`.
 */
export class GeminiProvider implements AiProvider {
  readonly providerName = 'gemini';
  private readonly fetchImpl: typeof globalThis.fetch;

  constructor(private readonly options: GeminiProviderOptions) {
    if (!options.apiKey.trim()) {
      throw new Error('GEMINI_API_KEY is required when AI_PROVIDER=gemini');
    }
    this.fetchImpl = options.fetchImpl ?? globalThis.fetch;
  }

  async generateStructured(
    request: AiGenerateRequest,
  ): Promise<AiGenerateResponse> {
    const start = Date.now();
    const model = request.model ?? this.options.defaultModel;
    const timeoutMs = request.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    this.assertPositiveTimeout(timeoutMs);

    const url = `${GEMINI_API_BASE}/models/${encodeURIComponent(model)}:generateContent`;
    const body = {
      ...(request.systemInstruction
        ? {
            systemInstruction: {
              parts: [{ text: request.systemInstruction }],
            },
          }
        : {}),
      contents: [{ role: 'user', parts: [{ text: request.prompt }] }],
      generationConfig: {
        temperature: 0.1,
        responseMimeType: 'application/json',
        responseJsonSchema: request.responseJsonSchema,
      },
    };

    const payload = await this.postJson<GeminiGenerateApiBody>(
      url,
      body,
      timeoutMs,
    );
    const text = (payload.candidates?.[0]?.content?.parts ?? [])
      .filter((part) => !part.thought && typeof part.text === 'string')
      .map((part) => part.text)
      .join('');
    if (!text) {
      throw new AiProviderError(
        'AI_INVALID_SCHEMA',
        'Gemini returned an empty response payload',
        true,
      );
    }

    let rawJson: unknown;
    try {
      rawJson = JSON.parse(text);
    } catch {
      throw new AiProviderError(
        'AI_INVALID_SCHEMA',
        'Gemini returned non-JSON text for structured output',
        true,
      );
    }

    return {
      rawJson,
      model,
      tokensIn: payload.usageMetadata?.promptTokenCount ?? null,
      tokensOut: payload.usageMetadata?.candidatesTokenCount ?? null,
      latencyMs: Date.now() - start,
    };
  }

  async embed(request: AiEmbedRequest): Promise<AiEmbedResponse> {
    const start = Date.now();
    const model = request.model ?? this.options.defaultEmbedModel;
    const dim = request.outputDimensionality ?? DEFAULT_EMBED_DIM;
    if (!Number.isInteger(dim) || dim <= 0) {
      throw new RangeError(
        `outputDimensionality must be a positive integer, got ${dim}`,
      );
    }
    const timeoutMs = request.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    this.assertPositiveTimeout(timeoutMs);

    const url = `${GEMINI_API_BASE}/models/${encodeURIComponent(model)}:embedContent`;
    const body = {
      content: { parts: [{ text: request.text }] },
      outputDimensionality: dim,
    };

    const payload = await this.postJson<GeminiEmbedApiBody>(
      url,
      body,
      timeoutMs,
    );
    const values = payload.embedding?.values;
    if (
      !Array.isArray(values) ||
      values.length !== dim ||
      values.some((v): boolean => typeof v !== 'number' || !Number.isFinite(v))
    ) {
      throw new AiProviderError(
        'AI_INVALID_SCHEMA',
        `Gemini embedding returned invalid vector values (expected ${dim} finite numbers)`,
        true,
      );
    }

    return {
      vector: l2Normalize(values as number[]),
      model,
      tokensIn: null,
      latencyMs: Date.now() - start,
    };
  }

  private assertPositiveTimeout(timeoutMs: number): void {
    if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) {
      throw new AiProviderError(
        'AI_TIMEOUT',
        `AI request timed out after ${timeoutMs}ms`,
        true,
      );
    }
  }

  private async postJson<T>(
    url: string,
    body: unknown,
    timeoutMs: number,
  ): Promise<T> {
    let response: Response;
    try {
      response = await this.fetchImpl(url, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-goog-api-key': this.options.apiKey,
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (error) {
      if (isTimeoutError(error)) {
        throw new AiProviderError(
          'AI_TIMEOUT',
          `Gemini request timed out after ${timeoutMs}ms`,
          true,
        );
      }
      throw new AiProviderError(
        'AI_PROVIDER_ERROR',
        error instanceof Error ? error.message : 'Gemini network failure',
        true,
      );
    }

    if (!response.ok) {
      await response.body?.cancel().catch(() => undefined);
      if (response.status === 429) {
        throw new AiProviderError(
          'AI_RATE_LIMITED',
          'Gemini API rate limit exceeded',
          true,
        );
      }
      const retryable = response.status >= 500 || response.status === 408;
      throw new AiProviderError(
        'AI_PROVIDER_ERROR',
        `Gemini API returned HTTP ${response.status}`,
        retryable,
      );
    }

    try {
      return (await response.json()) as T;
    } catch (error) {
      if (isTimeoutError(error)) {
        throw new AiProviderError(
          'AI_TIMEOUT',
          `Gemini response read timed out after ${timeoutMs}ms`,
          true,
        );
      }
      throw new AiProviderError(
        'AI_INVALID_SCHEMA',
        'Gemini API returned malformed JSON body',
        true,
      );
    }
  }
}
