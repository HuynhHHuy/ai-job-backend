import { createHash, randomBytes } from 'node:crypto';
import { Injectable, Logger } from '@nestjs/common';
import { StorageService } from '../storage/storage.service.js';
import {
  MAX_ACTIVE_CVS,
  MAX_CV_BYTES,
  toCvSummary,
  type CvSummaryResponse,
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
      return toCvSummary(created);
    } catch (error) {
      await this.cleanupObject(fileKey);
      throw error;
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
