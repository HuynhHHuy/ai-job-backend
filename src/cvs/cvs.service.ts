import { InjectQueue } from '@nestjs/bullmq';
import { createHash, randomBytes } from 'node:crypto';
import { Inject, Injectable, Logger } from '@nestjs/common';
import type { Queue } from 'bullmq';
import type { Redis } from 'ioredis';
import { todayVn } from '../common/date-vn.js';
import { buildJobId, QUEUE_NAMES } from '../queue/queue.constants.js';
import { REDIS } from '../redis/redis.module.js';
import {
  DEFAULT_DOWNLOAD_URL_TTL_SECONDS,
  StorageService,
} from '../storage/storage.service.js';
import type { CvParseJobData } from './cv-parse.processor.js';
import {
  MAX_ACTIVE_CVS,
  MAX_CV_BYTES,
  MAX_REPARSE_PER_DAY,
  toCvDetail,
  toCvSummary,
  type CvDetailResponse,
  type CvDownloadUrlResponse,
  type CvListResponse,
  type CvSummaryResponse,
  type ReparseCvResponse,
} from './cv.schemas.js';
import { CvsErrors } from './cvs.errors.js';
import { CvsRepository } from './cvs.repository.js';

const PDF_MAGIC = Buffer.from('%PDF-');

/** Checks the first 5 bytes for `%PDF-` instead of trusting extension or MIME (CV-01 AC1). */
export function isPdfMagicBytes(buffer: Buffer): boolean {
  return (
    buffer.length >= PDF_MAGIC.length && buffer.subarray(0, 5).equals(PDF_MAGIC)
  );
}

/** Strips path segments and control chars, caps at 255 chars (api-spec.md section 1.7). */
export function sanitizeCvFileName(originalName: string): string {
  const base = originalName.split(/[/\\]/).pop() ?? '';
  const cleaned = base
    .replace(/\p{Cc}/gu, '')
    .trim()
    .slice(0, 255);
  return cleaned.length > 0 ? cleaned : 'cv.pdf';
}

/** Generates a time-ordered RFC 9562 UUID v7 so `file_key` matches `cvs.id` before insert. */
export function newUuidV7(nowMs: number = Date.now()): string {
  const bytes = randomBytes(16);
  const ts = BigInt(nowMs);
  bytes[0] = Number((ts >> 40n) & 0xffn);
  bytes[1] = Number((ts >> 32n) & 0xffn);
  bytes[2] = Number((ts >> 24n) & 0xffn);
  bytes[3] = Number((ts >> 16n) & 0xffn);
  bytes[4] = Number((ts >> 8n) & 0xffn);
  bytes[5] = Number(ts & 0xffn);
  bytes[6] = (bytes[6] & 0x0f) | 0x70;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = bytes.toString('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export interface UploadedFile {
  originalname: string;
  size: number;
  buffer: Buffer;
}

/**
 * Candidate CV upload and default selection (CV-01, api-spec.md section 3.6).
 * Throws `AppError`; knows nothing of HTTP.
 */
@Injectable()
export class CvsService {
  private readonly logger = new Logger(CvsService.name);

  constructor(
    private readonly cvs: CvsRepository,
    private readonly storage: StorageService,
    @InjectQueue(QUEUE_NAMES.CV_PARSE)
    private readonly cvParseQueue: Queue<CvParseJobData>,
    @Inject(REDIS) private readonly redis: Redis,
  ) {}

  async uploadCv(
    candidateId: string,
    file: UploadedFile | undefined,
  ): Promise<CvSummaryResponse> {
    if (!file) {
      throw CvsErrors.invalidUpload('Thiếu file PDF');
    }
    if (file.size > MAX_CV_BYTES || file.buffer.length > MAX_CV_BYTES) {
      throw CvsErrors.fileTooLarge();
    }
    if (!isPdfMagicBytes(file.buffer)) {
      throw CvsErrors.invalidFileType();
    }

    // Fast pre-check before uploading bytes to object storage; re-checked in transaction.
    if ((await this.cvs.countActive(candidateId)) >= MAX_ACTIVE_CVS) {
      throw CvsErrors.cvLimitReached();
    }

    const id = newUuidV7();
    const fileKey = `cvs/${candidateId}/${id}.pdf`;
    const fileName = sanitizeCvFileName(file.originalname);
    const fileSha256 = createHash('sha256').update(file.buffer).digest('hex');

    await this.storage.putObject({
      key: fileKey,
      body: file.buffer,
      contentType: 'application/pdf',
    });

    try {
      const created = await this.cvs.createWithinLimit({
        id,
        candidateId,
        fileKey,
        fileName,
        fileSize: file.buffer.length,
        fileSha256,
      });
      if (!created) {
        throw CvsErrors.cvLimitReached();
      }
      await this.safeEnqueueParse({ cvId: created.id, force: false });
      return toCvSummary(created);
    } catch (error) {
      await this.cleanupObject(fileKey);
      throw error;
    }
  }

  async listMyCvs(candidateId: string): Promise<CvListResponse> {
    const rows = await this.cvs.findActiveByCandidate(candidateId);
    return { data: rows.map(toCvSummary) };
  }

  async getMyCv(candidateId: string, cvId: string): Promise<CvDetailResponse> {
    const row = await this.cvs.findDetailForCandidate(cvId, candidateId);
    if (!row) {
      throw CvsErrors.cvNotFound();
    }
    return toCvDetail(row);
  }

  async getDownloadUrl(
    candidateId: string,
    cvId: string,
  ): Promise<CvDownloadUrlResponse> {
    const file = await this.cvs.findFileForCandidate(cvId, candidateId);
    if (!file) {
      throw CvsErrors.cvNotFound();
    }
    const expiresAt = new Date(
      Date.now() + DEFAULT_DOWNLOAD_URL_TTL_SECONDS * 1000,
    ).toISOString();
    const url = await this.storage.getDownloadUrl({
      key: file.fileKey,
      fileName: file.fileName,
      expiresInSeconds: DEFAULT_DOWNLOAD_URL_TTL_SECONDS,
    });
    return { url, expiresAt };
  }

  async deleteMyCv(candidateId: string, cvId: string): Promise<void> {
    const result = await this.cvs.deleteOrHide(cvId, candidateId);
    if (!result) {
      throw CvsErrors.cvNotFound();
    }
    if (result.deletedFileKey) {
      await this.cleanupObject(result.deletedFileKey);
    }
  }

  async setDefaultCv(
    candidateId: string,
    cvId: string,
  ): Promise<CvSummaryResponse> {
    const updated = await this.cvs.setDefault(cvId, candidateId);
    if (!updated) {
      throw CvsErrors.cvNotFound();
    }
    return toCvSummary(updated);
  }

  /**
   * AI-01 AC4 / UC-09: retries parsing a FAILED CV (excluding `AI_CV_NO_TEXT`)
   * up to 3 times per CV per Vietnam day.
   */
  async reparseCv(
    candidateId: string,
    cvId: string,
  ): Promise<ReparseCvResponse> {
    const cv = await this.cvs.findDetailForCandidate(cvId, candidateId);
    if (!cv) {
      throw CvsErrors.cvNotFound();
    }
    if (cv.aiStatus !== 'FAILED' || cv.aiErrorCode === 'AI_CV_NO_TEXT') {
      throw CvsErrors.cvNotReparsable();
    }

    const rateKey = `cv:reparse:${cvId}:${todayVn()}`;
    const count = await this.redis.incr(rateKey);
    if (count === 1) {
      await this.redis.expire(rateKey, 25 * 3_600);
    }
    if (count > MAX_REPARSE_PER_DAY) {
      await this.redis.decr(rateKey).catch(() => undefined);
      throw CvsErrors.reparseLimitReached();
    }

    const updated = await this.cvs.resetForReparse(cvId, candidateId);
    if (!updated) {
      await this.redis.decr(rateKey).catch(() => undefined);
      throw CvsErrors.cvNotReparsable();
    }

    await this.safeEnqueueParse({ cvId, force: true });
    return { id: cvId, aiStatus: 'PENDING' };
  }

  private async safeEnqueueParse(data: CvParseJobData): Promise<void> {
    const jobId = data.force
      ? buildJobId('parse', data.cvId, String(Date.now()))
      : buildJobId('parse', data.cvId);
    try {
      await this.cvParseQueue.add('parse-cv', data, { jobId });
    } catch (error) {
      this.logger.warn(
        { err: error, cvId: data.cvId, jobId },
        'Failed to enqueue cv-parse job; maintenance queue will recover it',
      );
    }
  }

  private async cleanupObject(fileKey: string): Promise<void> {
    try {
      await this.storage.deleteObject(fileKey);
    } catch (error) {
      this.logger.warn(
        { err: error, fileKey },
        'Failed to clean up uploaded CV object after DB error',
      );
    }
  }
}
