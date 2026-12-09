import {
  Injectable,
  type CanActivate,
  type ExecutionContext,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { UserRole } from '../../generated/prisma/client.js';
import { AuthErrors } from '../auth.errors.js';
import type { AuthenticatedRequest } from '../decorators/current-user.decorator.js';
import { ROLES } from '../decorators/roles.decorator.js';

/**
 * Global guard, after `JwtAuthGuard`: a route with `@Roles(...)` answers
 * `403 FORBIDDEN` to any other role (AUTH-05 AC1). Ownership is checked in
 * services, not here (architecture.md section 7).
 */
@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const roles = this.reflector.getAllAndOverride<UserRole[] | undefined>(
      ROLES,
      [context.getHandler(), context.getClass()],
    );
    if (!roles) {
      return true;
    }
    const user = context.switchToHttp().getRequest<AuthenticatedRequest>().user;
    if (!user || !roles.includes(user.role)) {
      throw AuthErrors.forbidden();
    }
    return true;
  }
}
