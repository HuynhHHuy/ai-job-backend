import { z } from 'zod';
import { userSchema } from '../users/user.schema.js';

/**
 * Password rule of registration (AUTH-01 AC1, api-spec.md RegisterBody):
 * 8–72 characters with a letter and a digit. 72 only caps the input; argon2
 * has no such limit. Shared with the admin seed.
 */
export const passwordSchema = z
  .string()
  .min(8)
  .max(72)
  .regex(/\p{L}/u, 'Mật khẩu cần ít nhất 1 chữ cái')
  .regex(/\d/, 'Mật khẩu cần ít nhất 1 chữ số');

/** Trimmed first, then checked; stored as typed, compared as citext. */
export const emailSchema = z.string().trim().max(254).check(z.email());

/** ADMIN is not a choice: nobody registers as one (AUTH-01 AC3). */
export const registerSchema = z
  .strictObject({
    email: emailSchema,
    password: passwordSchema,
    fullName: z.string().trim().min(2).max(100),
    role: z.enum(['CANDIDATE', 'RECRUITER']),
  })
  .meta({ id: 'RegisterBody' });

export type RegisterBody = z.infer<typeof registerSchema>;

/**
 * Only presence and maximum length (api-spec.md LoginBody): a malformed
 * email is just a wrong one, answered 401 like any other.
 */
export const loginSchema = z
  .strictObject({
    email: z.string().trim().max(254),
    password: z.string().max(72),
  })
  .meta({ id: 'LoginBody' });

export type LoginBody = z.infer<typeof loginSchema>;

/** Access token lifetime in seconds (api-spec.md section 1.2). */
export const ACCESS_TOKEN_TTL_SECONDS = 15 * 60;

export const authResponseSchema = z
  .object({
    accessToken: z.string(),
    expiresIn: z.literal(ACCESS_TOKEN_TTL_SECONDS),
    user: userSchema,
  })
  .meta({ id: 'AuthResponse' });

export type AuthResponse = z.infer<typeof authResponseSchema>;
