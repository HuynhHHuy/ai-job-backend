import { z } from 'zod';
import { hashPassword } from '../auth/password.js';
import type { PrismaClient } from '../generated/prisma/client.js';

/** Same rules as registration (api-spec.md, RegisterBody). */
export const seedAdminSchema = z.object({
  SEED_ADMIN_EMAIL: z.email().max(254),
  SEED_ADMIN_PASSWORD: z
    .string()
    .min(8)
    .max(72)
    .regex(/\p{L}/u, 'Cần ít nhất 1 chữ cái')
    .regex(/\d/, 'Cần ít nhất 1 chữ số'),
  SEED_ADMIN_NAME: z.string().trim().min(2).max(100).default('Quản trị viên'),
});

export type SeedAdminInput = z.infer<typeof seedAdminSchema>;

export type SeedAdminResult = { id: string; created: boolean };

/**
 * Creates the admin account; nobody can register as ADMIN (AUTH-01 AC3).
 * Safe to run again: an existing admin with that email is left as it is,
 * password included. Throws when the email belongs to a non-admin.
 */
export async function seedAdmin(
  prisma: PrismaClient,
  input: SeedAdminInput,
): Promise<SeedAdminResult> {
  const existing = await prisma.user.findUnique({
    where: { email: input.SEED_ADMIN_EMAIL },
    select: { id: true, role: true },
  });
  if (existing) {
    if (existing.role !== 'ADMIN') {
      throw new Error(
        `${input.SEED_ADMIN_EMAIL} đã được dùng cho tài khoản ${existing.role}`,
      );
    }
    return { id: existing.id, created: false };
  }

  const admin = await prisma.user.create({
    data: {
      email: input.SEED_ADMIN_EMAIL,
      passwordHash: await hashPassword(input.SEED_ADMIN_PASSWORD),
      role: 'ADMIN',
      fullName: input.SEED_ADMIN_NAME,
    },
    select: { id: true },
  });
  return { id: admin.id, created: true };
}
