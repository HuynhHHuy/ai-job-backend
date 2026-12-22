import { createHash } from 'node:crypto';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { z } from 'zod';
import { todayVn } from '../common/date-vn.js';
import type { Env } from '../config/env.schema.js';
import type { Prisma } from '../generated/prisma/client.js';
import {
  AI_PROVIDER,
  AiProviderError,
  type AiEmbedResponse,
  type AiGenerateResponse,
  type AiProvider,
  type AiTaskType,
} from './ai-provider.interface.js';
import { AiRepository } from './ai.repository.js';
import { redactPii } from './pii-redactor.js';

const EMBED_PROMPT_VERSION = 'embed-v1';
const DEFAULT_EMBED_DIM = 768;

export function sha256Hex(input: string): string {
  return createHash('sha256').update(input, 'utf8').digest('hex');
}

/** Midnight of today in Vietnam (UTC+7) as a UTC `Date` (erd.md 3 `ai_calls`). */
export function startOfTodayVn(now: Date = new Date()): Date {
  return new Date(`${todayVn(now)}T00:00:00.000+07:00`);
}

export interface RunStructuredInput<T> {
  task: Exclude<AiTaskType, 'EMBED'>;
  prompt: string;
  systemInstruction?: string;
  schema: z.ZodType<T>;
  responseJsonSchema: Record<string, unknown>;
  promptVersion: string;
  /** Optional pre-computed SHA-256 cache key (e.g. `file_sha256` for PARSE_CV). */
  inputHash?: string;
  userId?: string | null;
  bypassCache?: boolean;
  timeoutMs?: number;
}

export interface RunStructuredResult<T> {
  data: T;
  model: string;
  cacheHit: boolean;
}

export interface EmbedInput {
  text: string;
  userId?: string | null;
  outputDimensionality?: number;
  timeoutMs?: number;
  bypassCache?: boolean;
}

export interface EmbedResult {
  vector: number[];
  model: string;
  cacheHit: boolean;
}

/**
 * Central AI orchestrator (S4-03, NFR-11, NFR-17):
 * redacts PII, checks `ai_cache`, enforces `AI_DAILY_LIMIT`, validates output
 * with Zod, and logs every call to `ai_calls`.
 */
@Injectable()
export class AiService {
  private readonly logger = new Logger(AiService.name);
  private readonly defaultLlmModel: string;
  private readonly defaultEmbedModel: string;
  private readonly dailyLimit: number;
  /** Stored next to each vector; only vectors with the same value are comparable (erd.md 3). */
  readonly embeddingModel: string;

  constructor(
    @Inject(AI_PROVIDER) private readonly provider: AiProvider,
    private readonly repo: AiRepository,
    config: ConfigService<Env, true>,
  ) {
    const isGemini = config.get('AI_PROVIDER', { infer: true }) === 'gemini';
    this.defaultLlmModel = isGemini
      ? config.get('GEMINI_MODEL', { infer: true })
      : 'fake-llm-v1';
    this.defaultEmbedModel = isGemini
      ? config.get('GEMINI_EMBED_MODEL', { infer: true })
      : 'fake-embed-v1';
    this.embeddingModel = `${this.defaultEmbedModel}@${DEFAULT_EMBED_DIM}`;
    this.dailyLimit = config.get('AI_DAILY_LIMIT', { infer: true });
  }

  async runStructured<T>(
    input: RunStructuredInput<T>,
  ): Promise<RunStructuredResult<T>> {
    const start = Date.now();
    const redactedPrompt = redactPii(input.prompt);
    const inputHash = input.inputHash ?? sha256Hex(redactedPrompt);
    const model = this.defaultLlmModel;
    const cacheKey = {
      task: input.task,
      inputHash,
      model,
      promptVersion: input.promptVersion,
    };

    if (!input.bypassCache) {
      const cached = await this.repo.findCache(cacheKey);
      if (cached !== null) {
        const parsed = input.schema.safeParse(cached);
        if (parsed.success) {
          await this.safeRecordCall({
            task: input.task,
            provider: this.provider.providerName,
            model,
            cacheHit: true,
            success: true,
            latencyMs: Date.now() - start,
            tokensIn: null,
            tokensOut: null,
            errorCode: null,
            userId: input.userId ?? null,
          });
          return { data: parsed.data, model, cacheHit: true };
        }
      }
    }

    await this.assertWithinDailyLimit(input.task, model, input.userId ?? null);

    let response: AiGenerateResponse;
    try {
      response = await this.provider.generateStructured({
        task: input.task,
        prompt: redactedPrompt,
        systemInstruction: input.systemInstruction,
        responseJsonSchema: input.responseJsonSchema,
        model,
        timeoutMs: input.timeoutMs,
      });
    } catch (error) {
      const code =
        error instanceof AiProviderError ? error.code : 'AI_PROVIDER_ERROR';
      await this.safeRecordCall({
        task: input.task,
        provider: this.provider.providerName,
        model,
        cacheHit: false,
        success: false,
        latencyMs: Date.now() - start,
        tokensIn: null,
        tokensOut: null,
        errorCode: code,
        userId: input.userId ?? null,
      });
      throw error;
    }

    const validated = input.schema.safeParse(response.rawJson);
    if (!validated.success) {
      await this.safeRecordCall({
        task: input.task,
        provider: this.provider.providerName,
        model: response.model,
        cacheHit: false,
        success: false,
        latencyMs: response.latencyMs,
        tokensIn: response.tokensIn,
        tokensOut: response.tokensOut,
        errorCode: 'AI_INVALID_SCHEMA',
        userId: input.userId ?? null,
      });
      throw new AiProviderError(
        'AI_INVALID_SCHEMA',
        'AI output did not match the expected schema',
        true,
      );
    }

    await this.safeUpsertCache(
      cacheKey,
      validated.data as Prisma.InputJsonValue,
    );
    await this.safeRecordCall({
      task: input.task,
      provider: this.provider.providerName,
      model: response.model,
      cacheHit: false,
      success: true,
      latencyMs: response.latencyMs,
      tokensIn: response.tokensIn,
      tokensOut: response.tokensOut,
      errorCode: null,
      userId: input.userId ?? null,
    });

    return { data: validated.data, model: response.model, cacheHit: false };
  }

  async embed(input: EmbedInput): Promise<EmbedResult> {
    const start = Date.now();
    const dim = input.outputDimensionality ?? DEFAULT_EMBED_DIM;
    const redactedText = redactPii(input.text);
    const inputHash = sha256Hex(redactedText);
    const model = this.defaultEmbedModel;
    const cacheKey = {
      task: 'EMBED' as const,
      inputHash,
      model,
      promptVersion: `${EMBED_PROMPT_VERSION}-d${dim}`,
    };

    if (!input.bypassCache) {
      const cached = await this.repo.findCache(cacheKey);
      if (
        Array.isArray(cached) &&
        cached.length === dim &&
        cached.every((v) => typeof v === 'number' && Number.isFinite(v))
      ) {
        await this.safeRecordCall({
          task: 'EMBED',
          provider: this.provider.providerName,
          model,
          cacheHit: true,
          success: true,
          latencyMs: Date.now() - start,
          tokensIn: null,
          tokensOut: null,
          errorCode: null,
          userId: input.userId ?? null,
        });
        return { vector: cached as number[], model, cacheHit: true };
      }
    }

    await this.assertWithinDailyLimit('EMBED', model, input.userId ?? null);

    let response: AiEmbedResponse;
    try {
      response = await this.provider.embed({
        text: redactedText,
        model,
        outputDimensionality: dim,
        timeoutMs: input.timeoutMs,
      });
    } catch (error) {
      const code =
        error instanceof AiProviderError ? error.code : 'AI_PROVIDER_ERROR';
      await this.safeRecordCall({
        task: 'EMBED',
        provider: this.provider.providerName,
        model,
        cacheHit: false,
        success: false,
        latencyMs: Date.now() - start,
        tokensIn: null,
        tokensOut: null,
        errorCode: code,
        userId: input.userId ?? null,
      });
      throw error;
    }

    if (
      response.vector.length !== dim ||
      response.vector.some((v) => !Number.isFinite(v))
    ) {
      await this.safeRecordCall({
        task: 'EMBED',
        provider: this.provider.providerName,
        model: response.model,
        cacheHit: false,
        success: false,
        latencyMs: response.latencyMs,
        tokensIn: response.tokensIn,
        tokensOut: null,
        errorCode: 'AI_INVALID_SCHEMA',
        userId: input.userId ?? null,
      });
      throw new AiProviderError(
        'AI_INVALID_SCHEMA',
        `Embedding vector length ${response.vector.length} did not match ${dim}`,
        true,
      );
    }

    await this.safeUpsertCache(cacheKey, response.vector);
    await this.safeRecordCall({
      task: 'EMBED',
      provider: this.provider.providerName,
      model: response.model,
      cacheHit: false,
      success: true,
      latencyMs: response.latencyMs,
      tokensIn: response.tokensIn,
      tokensOut: null,
      errorCode: null,
      userId: input.userId ?? null,
    });
    return {
      vector: response.vector,
      model: response.model,
      cacheHit: false,
    };
  }

  /**
   * Checks today's live call count (VN day, erd.md 3 `ai_calls`).
   * shortcut: DB count check without distributed lock allows up to worker-concurrency overshoot at the cap boundary.
   */
  private async assertWithinDailyLimit(
    task: AiTaskType,
    model: string,
    userId: string | null,
  ): Promise<void> {
    const usedToday = await this.repo.countLiveCallsSince(startOfTodayVn());
    if (usedToday >= this.dailyLimit) {
      await this.safeRecordCall({
        task,
        provider: this.provider.providerName,
        model,
        cacheHit: false,
        success: false,
        latencyMs: 0,
        tokensIn: null,
        tokensOut: null,
        errorCode: 'AI_DAILY_LIMIT_EXCEEDED',
        userId,
      });
      throw new AiProviderError(
        'AI_RATE_LIMITED',
        'Đã vượt giới hạn gọi AI trong ngày',
        false,
      );
    }
  }

  private async safeUpsertCache(
    key: Parameters<AiRepository['upsertCache']>[0],
    output: Prisma.InputJsonValue,
  ): Promise<void> {
    try {
      await this.repo.upsertCache(key, output);
    } catch (error) {
      this.logger.warn({ err: error, key }, 'Failed to write ai_cache');
    }
  }

  private async safeRecordCall(
    call: Parameters<AiRepository['recordCall']>[0],
  ): Promise<void> {
    try {
      await this.repo.recordCall(call);
    } catch (error) {
      this.logger.warn(
        { err: error, task: call.task },
        'Failed to write ai_calls',
      );
    }
  }
}
