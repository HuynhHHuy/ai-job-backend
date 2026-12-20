import { createHash } from 'node:crypto';
import { Inject, Injectable, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../config/env.schema.js';
import {
  AiProviderError,
  type AiEmbedRequest,
  type AiEmbedResponse,
  type AiGenerateRequest,
  type AiGenerateResponse,
  type AiProvider,
} from './ai-provider.interface.js';

export type FakeAiMode = 'normal' | 'slow' | 'error' | 'invalid_schema';

export const FAKE_AI_OPTIONS = Symbol('FAKE_AI_OPTIONS');

export interface FakeAiOptions {
  mode?: FakeAiMode;
  delayMs?: number;
}

const DEFAULT_EMBED_DIM = 768;
const VALID_MODES = new Set<FakeAiMode>([
  'normal',
  'slow',
  'error',
  'invalid_schema',
]);

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** Builds a deterministic, L2-normalized vector of length `dim` from `text`. */
function deterministicVector(text: string, dim: number): number[] {
  const values: number[] = [];
  let block = 0;
  while (values.length < dim) {
    const hash = createHash('sha256')
      .update(text)
      .update(':')
      .update(String(block))
      .digest();
    for (let i = 0; i + 1 < hash.length && values.length < dim; i += 2) {
      const uint16 = hash.readUInt16BE(i);
      values.push((uint16 / 32767.5) - 1);
    }
    block += 1;
  }
  const norm = Math.hypot(...values) || 1;
  return values.map((v) => v / norm);
}

function buildNormalPayload(task: AiGenerateRequest['task']): unknown {
  if (task === 'PARSE_CV') {
    return {
      fullName: 'Nguyễn Văn Mẫu',
      summary: 'Kỹ sư phần mềm có kinh nghiệm xây dựng hệ thống web.',
      skills: ['typescript', 'nodejs', 'postgresql'],
      experiences: [
        {
          company: 'Công ty Công nghệ Mẫu',
          title: 'Backend Engineer',
          startDate: '2023-01',
          endDate: null,
          description: 'Phát triển REST API và tối ưu cơ sở dữ liệu.',
        },
      ],
      education: [
        {
          school: 'Đại học Bách Khoa',
          degree: 'Cử nhân',
          major: 'Khoa học máy tính',
          startDate: '2019-09',
          endDate: '2023-06',
        },
      ],
      certifications: [],
      languages: ['Tiếng Việt', 'Tiếng Anh'],
      totalYearsExperience: 3,
    };
  }

  if (task === 'MATCH') {
    return {
      score: 78,
      subScores: { skills: 80, experience: 75, education: 80, level: 78 },
      strengths: ['Có kinh nghiệm NodeJS và PostgreSQL'],
      gaps: ['Chưa nêu kinh nghiệm triển khai Docker'],
      matchedSkills: ['nodejs', 'postgresql'],
      missingRequiredSkills: [],
      missingNiceToHaveSkills: ['docker'],
      summary: 'Ứng viên phù hợp tốt với yêu cầu kỹ thuật của vị trí.',
    };
  }

  return {
    highlightSkills: [
      { skill: 'nodejs', reason: 'Trùng khớp trực tiếp với kỹ năng bắt buộc' },
    ],
    rewrites: [
      {
        before: 'Làm backend API',
        after: 'Thiết kế và vận hành REST API bằng NodeJS và PostgreSQL',
      },
    ],
    gaps: ['Nêu rõ kinh nghiệm làm việc với Docker nếu đã từng sử dụng'],
  };
}

/**
 * Deterministic AI provider for local dev and automated tests (S4-01, NFR-14).
 * Supports 4 failure/latency simulation modes via `FAKE_AI_MODE`.
 */
@Injectable()
export class FakeAiProvider implements AiProvider {
  readonly providerName = 'fake';
  private readonly mode: FakeAiMode;
  private readonly delayMs: number;

  constructor(
    @Optional() config?: ConfigService<Env, true>,
    @Optional() @Inject(FAKE_AI_OPTIONS) overrides?: FakeAiOptions,
  ) {
    this.mode =
      overrides?.mode ??
      config?.get('FAKE_AI_MODE', { infer: true }) ??
      'normal';
    this.delayMs =
      overrides?.delayMs ??
      config?.get('FAKE_AI_DELAY_MS', { infer: true }) ??
      1_500;
    if (!VALID_MODES.has(this.mode)) {
      throw new RangeError(`Unsupported FAKE_AI_MODE: ${String(this.mode)}`);
    }
  }

  async generateStructured(
    request: AiGenerateRequest,
  ): Promise<AiGenerateResponse> {
    const start = Date.now();
    await this.applyModeDelay(request.timeoutMs);

    if (this.mode === 'error') {
      throw new AiProviderError(
        'AI_PROVIDER_ERROR',
        'Fake AI provider simulated an upstream failure',
        true,
      );
    }

    const rawJson =
      this.mode === 'invalid_schema'
        ? { invalid: true, skills: 'not-an-array' }
        : buildNormalPayload(request.task);

    return {
      rawJson,
      model: request.model ?? 'fake-llm-v1',
      tokensIn: Math.max(1, Math.ceil(request.prompt.length / 4)),
      tokensOut: 120,
      latencyMs: Date.now() - start,
    };
  }

  async embed(request: AiEmbedRequest): Promise<AiEmbedResponse> {
    const start = Date.now();
    await this.applyModeDelay(request.timeoutMs);

    if (this.mode === 'error') {
      throw new AiProviderError(
        'AI_PROVIDER_ERROR',
        'Fake AI provider simulated an embedding failure',
        true,
      );
    }

    const dim = request.outputDimensionality ?? DEFAULT_EMBED_DIM;
    if (!Number.isInteger(dim) || dim <= 0) {
      throw new RangeError(
        `outputDimensionality must be a positive integer, got ${dim}`,
      );
    }
    const vector =
      this.mode === 'invalid_schema'
        ? []
        : deterministicVector(request.text, dim);

    return {
      vector,
      model: request.model ?? 'fake-embed-v1',
      tokensIn: Math.max(1, Math.ceil(request.text.length / 4)),
      latencyMs: Date.now() - start,
    };
  }

  private async applyModeDelay(timeoutMs?: number): Promise<void> {
    if (timeoutMs !== undefined && timeoutMs <= 0) {
      throw new AiProviderError(
        'AI_TIMEOUT',
        `AI request timed out after ${timeoutMs}ms`,
        true,
      );
    }
    if (this.mode !== 'slow' || this.delayMs <= 0) {
      return;
    }
    if (timeoutMs !== undefined && timeoutMs < this.delayMs) {
      await sleep(timeoutMs);
      throw new AiProviderError(
        'AI_TIMEOUT',
        `AI request timed out after ${timeoutMs}ms`,
        true,
      );
    }
    await sleep(this.delayMs);
  }
}
