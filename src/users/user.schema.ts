import { z } from 'zod';

/**
 * `User` of api-spec.md section 3.1: what the API returns about an account.
 * Built field by field from the row, so `passwordHash` can never leak
 * (AUTH-01 AC4, api-spec.md section 1.3).
 */
export const userSchema = z
  .object({
    id: z.uuid(),
    email: z.email(),
    role: z.enum(['CANDIDATE', 'RECRUITER', 'ADMIN']),
    status: z.enum(['ACTIVE', 'LOCKED']),
    fullName: z.string(),
    phone: z.string().nullable(),
    createdAt: z.iso.datetime(),
  })
  .meta({ id: 'User' });

export type UserResponse = z.infer<typeof userSchema>;

/** The columns `toUserResponse` reads. */
export interface UserRow {
  id: string;
  email: string;
  role: UserResponse['role'];
  status: UserResponse['status'];
  fullName: string;
  phone: string | null;
  createdAt: Date;
}

export function toUserResponse(user: UserRow): UserResponse {
  return {
    id: user.id,
    email: user.email,
    role: user.role,
    status: user.status,
    fullName: user.fullName,
    phone: user.phone,
    createdAt: user.createdAt.toISOString(),
  };
}
