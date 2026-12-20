import { Injectable } from '@nestjs/common';
import type { Prisma } from '../generated/prisma/client.js';
import type { AiTask } from '../generated/prisma/enums.js';
import { PrismaService } from '../prisma/prisma.service.js';

export interface AiCacheKey {
  task: AiTask;
  inputHash: string;
  model: string;
  promptVersion: string;
}

export interface NewAiCall {
  task: AiTask;
  provider: string;
  model: string;
  cacheHit: boolean;
  success: boolean;
  latencyMs: number;
  tokensIn: number | null;
  tokensOut: number | null;
  errorCode: string | null;
  userId: string | null;
}

/** Data access for `ai_cache` and `ai_calls` (erd.md section 3). */
@Injectable()
export class AiRepository {
  constructor(private readonly prisma: PrismaService) {}

  async findCache(key: AiCacheKey): Promise<unknown> {
    const row = await this.prisma.aiCache.findUnique({
      where: {
        task_inputHash_model_promptVersion: key,
      },
      select: { output: true },
    });
    return row?.output ?? null;
  }

  async upsertCache(
    key: AiCacheKey,
    output: Prisma.InputJsonValue,
  ): Promise<void> {
    await this.prisma.aiCache.upsert({
      where: {
        task_inputHash_model_promptVersion: key,
      },
      create: { ...key, output },
      update: { output, createdAt: new Date() },
      select: { id: true },
    });
  }

  async recordCall(call: NewAiCall): Promise<void> {
    await this.prisma.aiCall.create({
      data: call,
      select: { id: true },
    });
  }

  /** Counts non-cached AI calls since `since` for NFR-17 daily cap enforcement. */
  countLiveCallsSince(since: Date): Promise<number> {
    return this.prisma.aiCall.count({
      where: {
        cacheHit: false,
        createdAt: { gte: since },
        OR: [
          { errorCode: null },
          { errorCode: { not: 'AI_DAILY_LIMIT_EXCEEDED' } },
        ],
      },
    });
  }
}
