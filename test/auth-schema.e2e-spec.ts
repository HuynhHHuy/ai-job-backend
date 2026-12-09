import { PrismaPg } from '@prisma/adapter-pg';
import { randomBytes, createHash } from 'node:crypto';
import { PrismaClient } from '../src/generated/prisma/client.js';
import { seedAdmin } from '../src/scripts/seed-admin.js';

const sha256 = (value: string) =>
  createHash('sha256').update(value).digest('hex');

// Tables users, refresh_tokens, audit_logs (S1-01, erd.md section 3).
describe.runIf(process.env.HAS_DATABASE)(
  'auth tables and admin seed (e2e)',
  () => {
    let prisma: PrismaClient;

    beforeAll(() => {
      prisma = new PrismaClient({
        adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
      });
    });

    afterAll(async () => {
      await prisma.$disconnect();
    });

    const input = {
      SEED_ADMIN_EMAIL: 'Admin@Example.com',
      SEED_ADMIN_PASSWORD: 'matkhau123',
      SEED_ADMIN_NAME: 'Quản trị viên',
    };

    describe('seedAdmin', () => {
      it('creates one ACTIVE admin with an argon2id hash, then leaves it alone', async () => {
        const first = await seedAdmin(prisma, input);
        const again = await seedAdmin(prisma, {
          ...input,
          SEED_ADMIN_EMAIL: 'admin@example.com',
          SEED_ADMIN_PASSWORD: 'khac12345',
        });

        expect(first.created).toBe(true);
        expect(again).toEqual({ id: first.id, created: false });
        const admin = await prisma.user.findUniqueOrThrow({
          where: { id: first.id },
        });
        expect(admin).toMatchObject({
          role: 'ADMIN',
          status: 'ACTIVE',
          fullName: 'Quản trị viên',
        });
        expect(admin.passwordHash).toMatch(/^\$argon2id\$/);
        // UUID v7: version nibble 7.
        expect(admin.id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-/);
      });

      it('refuses an email that belongs to a non-admin', async () => {
        await prisma.user.create({
          data: {
            email: 'hr@example.com',
            passwordHash: 'x',
            role: 'RECRUITER',
            fullName: 'Nhà tuyển dụng',
          },
        });

        await expect(
          seedAdmin(prisma, { ...input, SEED_ADMIN_EMAIL: 'HR@example.com' }),
        ).rejects.toThrow(/RECRUITER/);
      });
    });

    describe('users', () => {
      it('rejects an email that differs only in case (citext unique)', async () => {
        await prisma.user.create({
          data: {
            email: 'an@example.com',
            passwordHash: 'x',
            role: 'CANDIDATE',
            fullName: 'An',
          },
        });

        await expect(
          prisma.user.create({
            data: {
              email: 'AN@Example.com',
              passwordHash: 'x',
              role: 'CANDIDATE',
              fullName: 'An',
            },
          }),
        ).rejects.toMatchObject({ code: 'P2002' });
      });
    });

    describe('refresh_tokens', () => {
      const newToken = (userId: string, familyId: string) =>
        prisma.refreshToken.create({
          data: {
            userId,
            familyId,
            tokenHash: sha256(randomBytes(32).toString('base64url')),
            expiresAt: new Date(Date.now() + 7 * 24 * 3600 * 1000),
            ip: '203.0.113.7',
            userAgent: 'vitest',
          },
        });

      it('links a rotation and is deleted with its user (ON DELETE CASCADE)', async () => {
        const user = await prisma.user.create({
          data: {
            email: 'binh@example.com',
            passwordHash: 'x',
            role: 'CANDIDATE',
            fullName: 'Bình',
          },
        });
        const familyId = crypto.randomUUID();
        const old = await newToken(user.id, familyId);
        const next = await newToken(user.id, familyId);
        await prisma.refreshToken.update({
          where: { id: old.id },
          data: { revokedAt: new Date(), replacedById: next.id },
        });

        const rotated = await prisma.refreshToken.findUniqueOrThrow({
          where: { id: old.id },
          include: { replacedBy: true },
        });
        expect(rotated.replacedBy?.id).toBe(next.id);
        expect(rotated.ip).toBe('203.0.113.7');

        await prisma.user.delete({ where: { id: user.id } });
        await expect(
          prisma.refreshToken.count({ where: { familyId } }),
        ).resolves.toBe(0);
      });

      it('rejects a duplicate token hash', async () => {
        const user = await prisma.user.create({
          data: {
            email: 'chi@example.com',
            passwordHash: 'x',
            role: 'CANDIDATE',
            fullName: 'Chi',
          },
        });
        const token = await newToken(user.id, crypto.randomUUID());

        await expect(
          prisma.refreshToken.create({
            data: {
              userId: user.id,
              familyId: token.familyId,
              tokenHash: token.tokenHash,
              expiresAt: token.expiresAt,
            },
          }),
        ).rejects.toMatchObject({ code: 'P2002' });
      });
    });

    describe('audit_logs', () => {
      it('records an action and keeps its actor (ON DELETE RESTRICT)', async () => {
        const { id: adminId } = await seedAdmin(prisma, {
          ...input,
          SEED_ADMIN_EMAIL: 'root@example.com',
        });
        const target = await prisma.user.create({
          data: {
            email: 'dung@example.com',
            passwordHash: 'x',
            role: 'CANDIDATE',
            fullName: 'Dũng',
          },
        });

        const log = await prisma.auditLog.create({
          data: {
            actorId: adminId,
            action: 'user.lock',
            targetType: 'user',
            targetId: target.id,
            data: { reason: 'spam' },
          },
        });

        expect(log.data).toEqual({ reason: 'spam' });
        await expect(
          prisma.user.delete({ where: { id: adminId } }),
        ).rejects.toThrow();
      });
    });
  },
);
