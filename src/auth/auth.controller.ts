import {
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Post,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import {
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiTags,
  ApiTooManyRequestsResponse,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { AppError } from '../common/errors/app-error.js';
import {
  authResponseSchema,
  loginSchema,
  registerSchema,
  type AuthResponse,
  type LoginBody,
  type RegisterBody,
} from './auth.schemas.js';
import { AuthService, type ClientInfo, type Session } from './auth.service.js';
import { Public } from './decorators/public.decorator.js';
import { OriginGuard } from './guards/origin.guard.js';
import {
  clearRefreshCookie,
  readRefreshCookie,
  setRefreshCookie,
} from './refresh-cookie.js';

/**
 * api-spec.md section 3.1. The refresh token travels only in the
 * `__Secure-refresh` cookie, never in a body (ADR-010).
 */
@ApiTags('auth')
@Public()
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

  /** AUTH-03. No body: the token comes from the cookie. */
  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  @UseGuards(OriginGuard)
  @ApiOkResponse({ standardSchema: authResponseSchema })
  @ApiUnauthorizedResponse({ description: 'REFRESH_TOKEN_INVALID' })
  @ApiForbiddenResponse({
    description: 'ACCOUNT_LOCKED, ORIGIN_NOT_ALLOWED',
  })
  async refresh(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AuthResponse> {
    try {
      return this.respond(
        res,
        await this.auth.refresh(readRefreshCookie(req), clientInfo(req)),
      );
    } catch (error) {
      // A refused token is dropped from the browser (api-spec.md).
      if (error instanceof AppError && error.code === 'REFRESH_TOKEN_INVALID') {
        clearRefreshCookie(res);
      }
      throw error;
    }
  }

  /** AUTH-04. Works with an expired access token: no bearer needed. */
  @Post('logout')
  @HttpCode(HttpStatus.NO_CONTENT)
  @UseGuards(OriginGuard)
  @ApiNoContentResponse()
  @ApiForbiddenResponse({ description: 'ORIGIN_NOT_ALLOWED' })
  async logout(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<void> {
    await this.auth.logout(readRefreshCookie(req));
    clearRefreshCookie(res);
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
