import { SetMetadata } from '@nestjs/common';
import type { UserRole } from '../../generated/prisma/client.js';

export const ROLES = 'auth:roles';

/**
 * Restricts a route (or controller) to these roles; any other signed-in role
 * gets `403 FORBIDDEN` (AUTH-05 AC1). Without it, every role may call.
 */
export const Roles = (...roles: [UserRole, ...UserRole[]]) =>
  SetMetadata(ROLES, roles);
