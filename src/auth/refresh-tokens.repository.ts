import { Injectable } from '@nestjs/common';
import type { UserStatus } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { UserRow } from '../users/user.schema.js';

export interface NewRefreshToken {
  userId: string;
  familyId: string;
  tokenHash: string;
  expiresAt: Date;
  userAgent: string | null;
  ip: string | null;
}

export interface StoredRefreshToken {
  id: string;
  userId: string;
  familyId: string;
  expiresAt: Date;
  revokedAt: Date | null;
  replacedById: string | null;
  user: UserRow & { status: UserStatus };
}

/** Raised inside `rotate` to roll its transaction back. */
class AlreadyRotated extends Error {}

/** Queries on `refresh_tokens` (erd.md section 3, ADR-006). */
@Injectable()
export class RefreshTokensRepository {
  constructor(private readonly prisma: PrismaService) {}

  async create(data: NewRefreshToken): Promise<void> {
    await this.prisma.refreshToken.create({ data, select: { id: true } });
  }

  findByHash(tokenHash: string): Promise<StoredRefreshToken | null> {
    return this.prisma.refreshToken.findUnique({
      where: { tokenHash },
      select: {
        id: true,
        userId: true,
        familyId: true,
        expiresAt: true,
        revokedAt: true,
        replacedById: true,
        user: {
          select: {
            id: true,
            email: true,
            role: true,
            status: true,
            fullName: true,
            phone: true,
            createdAt: true,
          },
        },
      },
    });
  }

  /**
   * Revokes `oldId` and links it to a new token of the same family, in one
   * transaction. Returns false, writing nothing, when `oldId` was revoked in
   * the meantime: two requests spent the same token, which counts as reuse.
   */
  async rotate(oldId: string, next: NewRefreshToken): Promise<boolean> {
    try {
      await this.prisma.$transaction(async (tx) => {
        const created = await tx.refreshToken.create({
          data: next,
          select: { id: true },
        });
        // The row lock makes a concurrent rotation wait, then match nothing.
        const { count } = await tx.refreshToken.updateMany({
          where: { id: oldId, revokedAt: null },
          data: { revokedAt: new Date(), replacedById: created.id },
        });
        if (count === 0) {
          throw new AlreadyRotated();
        }
      });
      return true;
    } catch (error) {
      if (error instanceof AlreadyRotated) {
        return false;
      }
      throw error;
    }
  }

  /** Logout: revokes this token if it is still active. */
  async revokeByHash(tokenHash: string): Promise<void> {
    await this.prisma.refreshToken.updateMany({
      where: { tokenHash, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  /** Reuse of a rotated token: every session of the user ends (OQ-01). */
  async revokeAllForUser(userId: string): Promise<void> {
    await this.prisma.refreshToken.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }
}
