import { InjectQueue, Processor, WorkerHost } from '@nestjs/bullmq';
import { Inject, Logger, type OnModuleInit } from '@nestjs/common';
import type { Job, Queue } from 'bullmq';
import type { Redis } from 'ioredis';
import { parseDateOnly, todayVn } from '../common/date-vn.js';
import type { CvParseJobData } from '../cvs/cv-parse.processor.js';
import type { JobEmbedJobData } from '../jobs/job-embed.processor.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { buildJobId, QUEUE_NAMES } from '../queue/queue.constants.js';
import { REDIS } from '../redis/redis.module.js';

/** Repeatable cadence of the maintenance job (ADR-013): 5 minutes. */
export const MAINTENANCE_INTERVAL_MS = 5 * 60 * 1_000;
/** Wait 2 minutes before re-enqueuing PENDING records to avoid racing normal upload enqueue. */
export const PENDING_RECOVERY_AGE_MS = 2 * 60 * 1_000;
/** Threshold after which PROCESSING records are assumed stalled (ADR-013): 10 minutes. */
export const STUCK_PROCESSING_AGE_MS = 10 * 60 * 1_000;
/** Max automatic stuck-PROCESSING recoveries before marking FAILED (ADR-013). */
export const MAX_STUCK_RECOVERIES = 3;
/** Retention window for `ai_cache` entries (erd.md section 3): 90 days. */
export const AI_CACHE_RETENTION_MS = 90 * 24 * 60 * 60 * 1_000;
/** Grace period before deleting expired/revoked refresh tokens: 7 days. */
export const REFRESH_TOKEN_RETENTION_MS = 7 * 24 * 60 * 60 * 1_000;
export const RECOVERY_BATCH_SIZE = 100;
/**
 * Jobs without an embedding retried per tick. Each is tried once an hour, so an
 * AI outage costs at most this many calls per hour of the daily limit (NFR-17).
 * shortcut: this many jobs that always fail would hold back the rest, rotate them if that ever happens.
 */
export const EMBED_RECOVERY_BATCH_SIZE = 20;

const STUCK_FAILED_MESSAGE_VI =
  'Quá thời gian xử lý CV nhiều lần. Bạn có thể thử phân tích lại.';

export interface MaintenanceSummary {
  recoveredProcessingCvs: number;
  failedStuckCvs: number;
  requeuedPendingCvs: number;
  requeuedJobEmbeds: number;
  deletedRefreshTokens: number;
  deletedAiCache: number;
}

/**
 * Periodic maintenance processor (S4-06, NFR-04, NFR-05, ADR-013):
 * 1. Recovers stuck `PROCESSING` CVs (> 10 min) up to `MAX_STUCK_RECOVERIES` times, then marks `FAILED`.
 * 2. Re-enqueues orphaned `PENDING` CVs (> 2 min) acting as a lightweight outbox.
 * 3. Re-enqueues public jobs without an up-to-date embedding (AI-03 AC1).
 * 4. Deletes expired/revoked `refresh_tokens` (> 7 days) and old `ai_cache` (> 90 days).
 */
@Processor(QUEUE_NAMES.MAINTENANCE)
export class MaintenanceProcessor extends WorkerHost implements OnModuleInit {
  private readonly logger = new Logger(MaintenanceProcessor.name);

  constructor(
    private readonly prisma: PrismaService,
    @InjectQueue(QUEUE_NAMES.MAINTENANCE)
    private readonly maintenanceQueue: Queue,
    @InjectQueue(QUEUE_NAMES.CV_PARSE)
    private readonly cvParseQueue: Queue<CvParseJobData>,
    @InjectQueue(QUEUE_NAMES.JOB_EMBED)
    private readonly jobEmbedQueue: Queue<JobEmbedJobData>,
    @Inject(REDIS) private readonly redis: Redis,
  ) {
    super();
  }

  async onModuleInit(): Promise<void> {
    await this.maintenanceQueue.upsertJobScheduler(
      'maintenance-tick',
      { every: MAINTENANCE_INTERVAL_MS },
      { name: 'maintenance-tick', data: {} },
    );
  }

  async process(_job: Job): Promise<MaintenanceSummary> {
    return this.runMaintenance();
  }

  async runMaintenance(now: Date = new Date()): Promise<MaintenanceSummary> {
    const stuckCutoff = new Date(now.getTime() - STUCK_PROCESSING_AGE_MS);
    const pendingCutoff = new Date(now.getTime() - PENDING_RECOVERY_AGE_MS);
    const tokenCutoff = new Date(now.getTime() - REFRESH_TOKEN_RETENTION_MS);
    const cacheCutoff = new Date(now.getTime() - AI_CACHE_RETENTION_MS);
    const windowBucket = String(
      Math.floor(now.getTime() / MAINTENANCE_INTERVAL_MS),
    );

    const stuckAgeFilter = [
      { aiUpdatedAt: { lt: stuckCutoff } },
      { aiUpdatedAt: null, updatedAt: { lt: stuckCutoff } },
    ];

    // 1. Recover CVs stuck in PROCESSING > 10 minutes (bounded by MAX_STUCK_RECOVERIES)
    const stuckCvs = await this.prisma.cv.findMany({
      where: {
        hiddenAt: null,
        aiStatus: 'PROCESSING',
        OR: stuckAgeFilter,
      },
      take: RECOVERY_BATCH_SIZE,
      select: { id: true },
    });

    const idsToReset: string[] = [];
    const idsToFail: string[] = [];
    for (const cv of stuckCvs) {
      const attempts = await this.incrementStuckCount(cv.id);
      if (attempts > MAX_STUCK_RECOVERIES) {
        idsToFail.push(cv.id);
      } else {
        idsToReset.push(cv.id);
      }
    }

    let recoveredProcessingCvs = 0;
    if (idsToReset.length > 0) {
      const resetRows = await this.prisma.cv.updateManyAndReturn({
        where: {
          id: { in: idsToReset },
          hiddenAt: null,
          aiStatus: 'PROCESSING',
          OR: stuckAgeFilter,
        },
        data: { aiStatus: 'PENDING', aiUpdatedAt: now },
        select: { id: true },
      });
      recoveredProcessingCvs = resetRows.length;
      for (const row of resetRows) {
        await this.safeRequeueCv(row.id, windowBucket);
      }
    }

    let failedStuckCvs = 0;
    if (idsToFail.length > 0) {
      const failed = await this.prisma.cv.updateMany({
        where: {
          id: { in: idsToFail },
          hiddenAt: null,
          aiStatus: 'PROCESSING',
          OR: stuckAgeFilter,
        },
        data: {
          aiStatus: 'FAILED',
          aiErrorCode: 'AI_FAILED',
          aiError: STUCK_FAILED_MESSAGE_VI,
          aiUpdatedAt: now,
        },
      });
      failedStuckCvs = failed.count;
    }

    // 2. Re-enqueue orphaned PENDING CVs older than 2 minutes
    const pendingCvs = await this.prisma.cv.findMany({
      where: {
        hiddenAt: null,
        aiStatus: 'PENDING',
        OR: [
          { aiUpdatedAt: { lt: pendingCutoff } },
          { aiUpdatedAt: null, createdAt: { lt: pendingCutoff } },
        ],
      },
      take: RECOVERY_BATCH_SIZE,
      select: { id: true },
    });

    let requeuedPendingCvs = 0;
    for (const row of pendingCvs) {
      if (await this.safeRequeueCv(row.id, windowBucket)) {
        requeuedPendingCvs += 1;
      }
    }

    // 3. Re-enqueue jobs whose embedding never succeeded (enqueue failed, AI
    // down, daily limit) or that opened before embeddings existed
    const requeuedJobEmbeds = await this.requeueMissingEmbeddings(
      now,
      pendingCutoff,
    );

    // 4. Delete expired/revoked refresh_tokens and 90-day-old ai_cache rows
    const [deletedTokens, deletedCache] = await Promise.all([
      this.prisma.refreshToken.deleteMany({
        where: {
          OR: [
            { expiresAt: { lt: tokenCutoff } },
            { revokedAt: { lt: tokenCutoff } },
          ],
        },
      }),
      this.prisma.aiCache.deleteMany({
        where: { createdAt: { lt: cacheCutoff } },
      }),
    ]);

    const summary: MaintenanceSummary = {
      recoveredProcessingCvs,
      failedStuckCvs,
      requeuedPendingCvs,
      requeuedJobEmbeds,
      deletedRefreshTokens: deletedTokens.count,
      deletedAiCache: deletedCache.count,
    };

    if (
      summary.recoveredProcessingCvs > 0 ||
      summary.failedStuckCvs > 0 ||
      summary.requeuedPendingCvs > 0 ||
      summary.requeuedJobEmbeds > 0 ||
      summary.deletedRefreshTokens > 0 ||
      summary.deletedAiCache > 0
    ) {
      this.logger.log(summary, 'Maintenance tick completed');
    }

    return summary;
  }

  private async requeueMissingEmbeddings(
    now: Date,
    updatedBefore: Date,
  ): Promise<number> {
    const jobs = await this.prisma.job.findMany({
      where: {
        status: 'OPEN',
        deletedAt: null,
        hiddenAt: null,
        deadline: { gte: parseDateOnly(todayVn(now)) },
        embeddingModel: null,
        updatedAt: { lt: updatedBefore },
      },
      orderBy: { updatedAt: 'asc' },
      take: EMBED_RECOVERY_BATCH_SIZE,
      select: { id: true },
    });
    const hourBucket = String(Math.floor(now.getTime() / 3_600_000));
    let requeued = 0;
    for (const { id } of jobs) {
      try {
        await this.jobEmbedQueue.add(
          'embed-job',
          { jobId: id },
          { jobId: buildJobId('embed', id, 'rec', hourBucket), attempts: 1 },
        );
        requeued += 1;
      } catch (error) {
        this.logger.warn(
          { err: error, jobId: id },
          'Failed to re-enqueue job-embed during maintenance',
        );
      }
    }
    return requeued;
  }

  private async incrementStuckCount(cvId: string): Promise<number> {
    const key = `cv:stuck-recovery:${cvId}`;
    const count = await this.redis.incr(key);
    if (count === 1) {
      await this.redis.expire(key, 24 * 3_600);
    }
    return count;
  }

  private async safeRequeueCv(
    cvId: string,
    windowBucket: string,
  ): Promise<boolean> {
    const jobId = buildJobId('parse', cvId, 'rec', windowBucket);
    try {
      await this.cvParseQueue.add(
        'parse-cv',
        { cvId, force: false },
        { jobId },
      );
      return true;
    } catch (error) {
      this.logger.warn(
        { err: error, cvId, jobId },
        'Failed to re-enqueue CV during maintenance',
      );
      return false;
    }
  }
}
