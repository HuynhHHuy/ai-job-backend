import type { Queue } from 'bullmq';
import type { Redis } from 'ioredis';
import { describe, expect, it, vi } from 'vitest';
import type { CvParseJobData } from '../cvs/cv-parse.processor.js';
import type { JobEmbedJobData } from '../jobs/job-embed.processor.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import {
  AI_CACHE_RETENTION_MS,
  MAINTENANCE_INTERVAL_MS,
  MaintenanceProcessor,
  MAX_STUCK_RECOVERIES,
  REFRESH_TOKEN_RETENTION_MS,
  STUCK_PROCESSING_AGE_MS,
} from './maintenance.processor.js';

function makeHarness() {
  const prisma = {
    cv: {
      findMany: vi.fn(),
      updateManyAndReturn: vi.fn(),
      updateMany: vi.fn().mockResolvedValue({ count: 0 }),
    },
    job: { findMany: vi.fn().mockResolvedValue([]) },
    refreshToken: {
      deleteMany: vi.fn().mockResolvedValue({ count: 3 }),
    },
    aiCache: {
      deleteMany: vi.fn().mockResolvedValue({ count: 5 }),
    },
  };
  const maintenanceQueue = {
    upsertJobScheduler: vi.fn().mockResolvedValue(undefined),
  };
  const cvParseQueue = {
    add: vi.fn().mockResolvedValue(undefined),
  };
  const jobEmbedQueue = { add: vi.fn().mockResolvedValue(undefined) };
  const redis = {
    incr: vi.fn().mockResolvedValue(1),
    expire: vi.fn().mockResolvedValue(1),
  };
  const processor = new MaintenanceProcessor(
    prisma as unknown as PrismaService,
    maintenanceQueue as unknown as Queue,
    cvParseQueue as unknown as Queue<CvParseJobData>,
    jobEmbedQueue as unknown as Queue<JobEmbedJobData>,
    redis as unknown as Redis,
  );
  return {
    processor,
    prisma,
    maintenanceQueue,
    cvParseQueue,
    jobEmbedQueue,
    redis,
  };
}

describe('MaintenanceProcessor (S4-06)', () => {
  it('registers the 5-minute repeatable job scheduler on module init', async () => {
    const { processor, maintenanceQueue } = makeHarness();
    await processor.onModuleInit();

    expect(maintenanceQueue.upsertJobScheduler).toHaveBeenCalledWith(
      'maintenance-tick',
      { every: MAINTENANCE_INTERVAL_MS },
      { name: 'maintenance-tick', data: {} },
    );
  });

  it('recovers stuck PROCESSING CVs with age guard, marks poison-pill CVs FAILED, re-enqueues PENDING, and prunes old rows', async () => {
    const { processor, prisma, cvParseQueue, redis } = makeHarness();
    const now = new Date('2026-12-20T16:00:00.000Z');
    const stuckCutoff = new Date(now.getTime() - STUCK_PROCESSING_AGE_MS);
    const tokenCutoff = new Date(now.getTime() - REFRESH_TOKEN_RETENTION_MS);
    const cacheCutoff = new Date(now.getTime() - AI_CACHE_RETENTION_MS);

    prisma.cv.findMany
      .mockResolvedValueOnce([{ id: 'cv-stuck-1' }, { id: 'cv-poison-1' }])
      .mockResolvedValueOnce([{ id: 'cv-pending-1' }]);
    redis.incr
      .mockResolvedValueOnce(1)
      .mockResolvedValueOnce(MAX_STUCK_RECOVERIES + 1);
    prisma.cv.updateManyAndReturn.mockResolvedValue([{ id: 'cv-stuck-1' }]);
    prisma.cv.updateMany.mockResolvedValue({ count: 1 });

    const summary = await processor.runMaintenance(now);

    expect(summary).toEqual({
      recoveredProcessingCvs: 1,
      failedStuckCvs: 1,
      requeuedPendingCvs: 1,
      requeuedJobEmbeds: 0,
      deletedRefreshTokens: 3,
      deletedAiCache: 5,
    });
    expect(prisma.cv.updateManyAndReturn).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          id: { in: ['cv-stuck-1'] },
          aiStatus: 'PROCESSING',
          OR: [
            { aiUpdatedAt: { lt: stuckCutoff } },
            { aiUpdatedAt: null, updatedAt: { lt: stuckCutoff } },
          ],
        }),
      }),
    );
    expect(prisma.cv.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          id: { in: ['cv-poison-1'] },
          aiStatus: 'PROCESSING',
        }),
        data: expect.objectContaining({
          aiStatus: 'FAILED',
          aiErrorCode: 'AI_FAILED',
        }),
      }),
    );
    expect(cvParseQueue.add).toHaveBeenCalledWith(
      'parse-cv',
      { cvId: 'cv-stuck-1', force: false },
      expect.objectContaining({ jobId: expect.stringContaining('cv-stuck-1') }),
    );
    expect(prisma.refreshToken.deleteMany).toHaveBeenCalledWith({
      where: {
        OR: [
          { expiresAt: { lt: tokenCutoff } },
          { revokedAt: { lt: tokenCutoff } },
        ],
      },
    });
    expect(prisma.aiCache.deleteMany).toHaveBeenCalledWith({
      where: { createdAt: { lt: cacheCutoff } },
    });
  });

  it('continues cleanup even if re-enqueuing one CV fails and skips stuck update when none stuck', async () => {
    const { processor, prisma, cvParseQueue } = makeHarness();
    prisma.cv.findMany
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([{ id: 'cv-1' }, { id: 'cv-2' }]);
    cvParseQueue.add
      .mockRejectedValueOnce(new Error('Redis hiccup'))
      .mockResolvedValueOnce(undefined);

    const summary = await processor.runMaintenance(
      new Date('2026-12-20T16:00:00.000Z'),
    );

    expect(prisma.cv.updateManyAndReturn).not.toHaveBeenCalled();
    expect(summary.requeuedPendingCvs).toBe(1);
    expect(summary.deletedRefreshTokens).toBe(3);
    expect(summary.deletedAiCache).toBe(5);
  });

  it('retries public jobs without an embedding once an hour, one AI attempt each (S6-04)', async () => {
    const { processor, prisma, jobEmbedQueue } = makeHarness();
    prisma.cv.findMany.mockResolvedValue([]);
    prisma.job.findMany.mockResolvedValue([{ id: 'job-1' }, { id: 'job-2' }]);
    jobEmbedQueue.add.mockRejectedValueOnce(new Error('Redis hiccup'));
    const now = new Date('2026-12-20T16:00:00.000Z');

    const summary = await processor.runMaintenance(now);
    await processor.runMaintenance(new Date(now.getTime() + 5 * 60_000));

    expect(summary.requeuedJobEmbeds).toBe(1);
    expect(prisma.job.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          status: 'OPEN',
          embeddingModel: null,
          hiddenAt: null,
          deletedAt: null,
        }),
      }),
    );
    const options = jobEmbedQueue.add.mock.calls
      .filter(([, data]) => (data as JobEmbedJobData).jobId === 'job-2')
      .map((call) => call[2] as { jobId: string; attempts: number });
    // Same id within the hour: BullMQ ignores the second add.
    expect(new Set(options.map((o) => o.jobId)).size).toBe(1);
    expect(options[0]?.attempts).toBe(1);
  });
});
