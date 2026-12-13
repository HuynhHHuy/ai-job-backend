import {
  Injectable,
  type CanActivate,
  type ExecutionContext,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AuthErrors } from '../auth.errors.js';
import type { AuthenticatedRequest } from '../decorators/current-user.decorator.js';
import { IS_OPTIONAL_AUTH } from '../decorators/optional-auth.decorator.js';
import { IS_PUBLIC } from '../decorators/public.decorator.js';
import { TokenService } from '../token.service.js';

/**
 * Global guard (architecture.md section 7): every route needs a valid access
 * token in `Authorization: Bearer`, unless marked `@Public()` or
 * `@OptionalAuth()` (OQ-24). Missing, malformed, badly signed or expired →
 * `401 UNAUTHENTICATED` (AUTH-05 AC1). Reads only the token's claims, never
 * the database (api-spec.md OQ-04).
 */
@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly tokens: TokenService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) {
      return true;
    }

    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const isOptional = this.reflector.getAllAndOverride<boolean>(
      IS_OPTIONAL_AUTH,
      [context.getHandler(), context.getClass()],
    );
    if (isOptional && request.headers.authorization === undefined) {
      return true;
    }

    const [scheme, token] = request.headers.authorization?.split(' ') ?? [];
    if (scheme?.toLowerCase() !== 'bearer' || !token) {
      throw AuthErrors.unauthenticated();
    }
    const user = await this.tokens.verifyAccessToken(token);
    if (!user) {
      throw AuthErrors.unauthenticated();
    }
    request.user = user;
    return true;
  }
}
