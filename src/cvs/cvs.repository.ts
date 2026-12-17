import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import {
  MAX_ACTIVE_CVS,
  type CvDetailRow,
  type CvFileRow,
  type CvRow,
} from './cv.schemas.js';

const CV_SUMMARY_COLUMNS = {
  id: true,
  fileName: true,
  fileSize: true,
  isDefault: true,
  aiStatus: true,
  aiError: true,
  aiErrorCode: true,
  createdAt: true,
  aiUpdatedAt: true,
} as const;

export interface NewCv {
  id: string;
  candidateId: string;
  fileKey: string;
  fileName: string;
  fileSize: number;
  fileSha256: string;
}

/** Queries on `cvs`. Active CVs are rows with `hidden_at IS NULL`. */
@Injectable()
export class CvsRepository {
  constructor(private readonly prisma: PrismaService) {}

  countActive(candidateId: string): Promise<number> {
    return this.prisma.cv.count({
      where: { candidateId, hiddenAt: null },
    });
  }

  /** Default CV first, then newest (CV-02, W04). */
  findActiveByCandidate(candidateId: string): Promise<CvRow[]> {
    return this.prisma.cv.findMany({
      where: { candidateId, hiddenAt: null },
      select: CV_SUMMARY_COLUMNS,
      orderBy: [{ isDefault: 'desc' }, { createdAt: 'desc' }],
    });
  }

  findDetailForCandidate(
    id: string,
    candidateId: string,
  ): Promise<CvDetailRow | null> {
    return this.prisma.cv.findFirst({
      where: { id, candidateId, hiddenAt: null },
      select: { ...CV_SUMMARY_COLUMNS, parsed: true },
    });
  }

  findFileForCandidate(
    id: string,
    candidateId: string,
  ): Promise<CvFileRow | null> {
    return this.prisma.cv.findFirst({
      where: { id, candidateId, hiddenAt: null },
      select: { id: true, fileKey: true, fileName: true },
    });
  }

  /**
   * Deletes an unused CV or hides a CV already referenced by an application
   * (CV-02 AC1, BR-07, OQ-22). Returns the S3 key to delete when the row was
   * hard-deleted, `null` when hidden, or `undefined` when not found.
   */
  deleteOrHide(
    id: string,
    candidateId: string,
  ): Promise<{ deletedFileKey: string | null } | null> {
    return this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${candidateId}, 0))`;

      const cv = await tx.cv.findFirst({
        where: { id, candidateId, hiddenAt: null },
        select: { id: true, fileKey: true },
      });
      if (!cv) {
        return null;
      }

      if (await this.hasApplications(cv.id)) {
        await tx.cv.update({
          where: { id: cv.id },
          data: { hiddenAt: new Date(), isDefault: false },
          select: { id: true },
        });
        return { deletedFileKey: null };
      }

      await tx.cv.delete({ where: { id: cv.id }, select: { id: true } });
      return { deletedFileKey: cv.fileKey };
    });
  }

  /** Wired to `applications` table in S3-04 (CV-02 AC1). */
  hasApplications(_cvId: string): Promise<boolean> {
    return Promise.resolve(false);
  }

  /**
   * Atomically enforces the 5-CV limit (CV-01 AC2) and marks the first CV
   * as default (OQ-22) under a per-candidate transaction advisory lock.
   * Returns `null` when the candidate already has 5 active CVs.
   */
  createWithinLimit(data: NewCv): Promise<CvRow | null> {
    return this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${data.candidateId}, 0))`;

      const activeCount = await tx.cv.count({
        where: { candidateId: data.candidateId, hiddenAt: null },
      });
      if (activeCount >= MAX_ACTIVE_CVS) {
        return null;
      }

      const existingDefault = await tx.cv.findFirst({
        where: {
          candidateId: data.candidateId,
          hiddenAt: null,
          isDefault: true,
        },
        select: { id: true },
      });

      return tx.cv.create({
        data: {
          ...data,
          isDefault: existingDefault === null,
        },
        select: CV_SUMMARY_COLUMNS,
      });
    });
  }

  /**
   * Atomically switches the candidate's default CV (CV-01 AC2).
   * Returns `null` when the CV does not exist, belongs to someone else, or is hidden.
   */
  setDefault(id: string, candidateId: string): Promise<CvRow | null> {
    return this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${candidateId}, 0))`;

      const target = await tx.cv.findFirst({
        where: { id, candidateId, hiddenAt: null },
        select: { id: true },
      });
      if (!target) {
        return null;
      }

      await tx.cv.updateMany({
        where: { candidateId, isDefault: true, id: { not: id } },
        data: { isDefault: false },
      });

      return tx.cv.update({
        where: { id },
        data: { isDefault: true },
        select: CV_SUMMARY_COLUMNS,
      });
    });
  }
}
