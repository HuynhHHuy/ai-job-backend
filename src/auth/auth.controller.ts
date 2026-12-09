import {
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Post,
  Req,
  Res,
} from '@nestjs/common';
import {
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiOkResponse,
  ApiTags,
  ApiTooManyRequestsResponse,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import type { Request, Response } from 'express';
import {
  authResponseSchema,
  loginSchema,
  registerSchema,
  type AuthResponse,
  type LoginBody,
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

  /** AUTH-02. Creates nothing: 200. */
  @Post('login')
  @HttpCode(HttpStatus.OK)
  @ApiOkResponse({ standardSchema: authResponseSchema })
  @ApiUnauthorizedResponse({ description: 'INVALID_CREDENTIALS' })
  @ApiForbiddenResponse({ description: 'ACCOUNT_LOCKED' })
  @ApiTooManyRequestsResponse({ description: 'TOO_MANY_LOGIN_ATTEMPTS' })
  async login(
    @Body({ schema: loginSchema }) body: LoginBody,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AuthResponse> {
    return this.respond(res, await this.auth.login(body, clientInfo(req)));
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
