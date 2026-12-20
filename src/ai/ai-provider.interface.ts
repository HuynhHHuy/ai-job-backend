export const AI_PROVIDER = Symbol('AI_PROVIDER');

export type AiTaskType = 'PARSE_CV' | 'MATCH' | 'EMBED' | 'SUGGEST';

export type AiProviderErrorCode =
  | 'AI_TIMEOUT'
  | 'AI_PROVIDER_ERROR'
  | 'AI_RATE_LIMITED'
  | 'AI_INVALID_SCHEMA';

export class AiProviderError extends Error {
  constructor(
    readonly code: AiProviderErrorCode,
    message: string,
    readonly retryable: boolean,
  ) {
    super(message);
    this.name = 'AiProviderError';
  }
}

export interface AiGenerateRequest {
  task: Exclude<AiTaskType, 'EMBED'>;
  prompt: string;
  systemInstruction?: string;
  responseJsonSchema: Record<string, unknown>;
  model?: string;
  timeoutMs?: number;
}

export interface AiGenerateResponse {
  rawJson: unknown;
  model: string;
  tokensIn: number | null;
  tokensOut: number | null;
  latencyMs: number;
}

export interface AiEmbedRequest {
  text: string;
  model?: string;
  outputDimensionality?: number;
  timeoutMs?: number;
}

export interface AiEmbedResponse {
  vector: number[];
  model: string;
  tokensIn: number | null;
  latencyMs: number;
}

/**
 * Provider abstraction for structured LLM output and text embeddings (NFR-14).
 * Implemented by `FakeAiProvider` (dev/test) and `GeminiProvider` (production).
 */
export interface AiProvider {
  readonly providerName: string;
  generateStructured(request: AiGenerateRequest): Promise<AiGenerateResponse>;
  embed(request: AiEmbedRequest): Promise<AiEmbedResponse>;
}
