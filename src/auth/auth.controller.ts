import { Body, Controller, Post, Req, Res } from '@nestjs/common';
import {
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiTags,
} from '@nestjs/swagger';
import type { Request, Response } from 'express';
import {
  authResponseSchema,
  registerSchema,
  type AuthResponse,
  type RegisterBody,
} from './auth.schemas.js';
import { AuthService, type ClientInfo, type Session } from './auth.service.js';
import { setRefreshCookie } from './refresh-cookie.js';

/**
 * api-spec.md section 3.1. The refresh token travels only in the
 * `__Secure-refresh` cookie, never in a body (ADR-010).
 */
@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  /** AUTH-01. */
  @Post('register')
  @ApiCreatedResponse({ standardSchema: authResponseSchema })
  @ApiConflictResponse({ description: 'EMAIL_ALREADY_EXISTS' })
  async register(
    @Body({ schema: registerSchema }) body: RegisterBody,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AuthResponse> {
    return this.respond(res, await this.auth.register(body, clientInfo(req)));
  }

  private respond(res: Response, session: Session): AuthResponse {
    const { refreshToken, ...body } = session;
    setRefreshCookie(res, refreshToken);
    return body;
  }
}

/** Exported for tests. */
export function clientInfo(req: Request): ClientInfo {
  return {
    // Behind Caddy, the client's address (TRUST_PROXY_HOPS). Null, never a
    // placeholder: the column is `inet` and would refuse it with a 500.
    ip: req.ip ?? req.socket.remoteAddress ?? null,
    userAgent: req.headers['user-agent']?.slice(0, 512) ?? null,
  };
}
