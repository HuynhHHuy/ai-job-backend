import { createParamDecorator, type ExecutionContext } from '@nestjs/common';
import type { Request } from 'express';
import type { UserRole } from '../../generated/prisma/client.js';

/**
 * The caller, from the access token's claims: no database read (api-spec.md
 * OQ-04). A locked user keeps access until the token expires (≤ 15 min).
 */
export interface AuthUser {
  id: string;
  role: UserRole;
}

export type AuthenticatedRequest = Request & { user?: AuthUser };

/** The signed-in user. Only on routes that are not `@Public()`. */
export const CurrentUser = createParamDecorator(
  (_data: unknown, context: ExecutionContext): AuthUser => {
    const user = context.switchToHttp().getRequest<AuthenticatedRequest>().user;
    if (!user) {
      throw new Error('@CurrentUser() on a route without authentication');
    }
    return user;
  },
);

/** The signed-in user when present, or `undefined` for guests (`@OptionalAuth()`). */
export const OptionalUser = createParamDecorator(
  (_data: unknown, context: ExecutionContext): AuthUser | undefined => {
    return context.switchToHttp().getRequest<AuthenticatedRequest>().user;
  },
);
