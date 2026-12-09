import {
  Injectable,
  type CanActivate,
  type ExecutionContext,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Request } from 'express';
import type { Env } from '../../config/env.schema.js';
import { AuthErrors } from '../auth.errors.js';

/**
 * CSRF defence of the endpoints that read the refresh cookie (NFR-10): the
 * `Origin` header must be one of WEB_ORIGINS. A missing `Origin` is refused
 * too (api-spec.md OQ-05), so curl and Swagger UI cannot call them.
 */
@Injectable()
export class OriginGuard implements CanActivate {
  private readonly allowed: ReadonlySet<string>;

  constructor(config: ConfigService<Env, true>) {
    this.allowed = new Set(config.get('WEB_ORIGINS', { infer: true }));
  }

  canActivate(context: ExecutionContext): boolean {
    const origin = context.switchToHttp().getRequest<Request>().headers.origin;
    if (!origin || !this.allowed.has(origin)) {
      throw AuthErrors.originNotAllowed();
    }
    return true;
  }
}
