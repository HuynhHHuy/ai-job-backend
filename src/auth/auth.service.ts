import { randomBytes, randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client.js';
import {
  toUserResponse,
  type UserResponse,
  type UserRow,
} from '../users/user.schema.js';
import { UsersRepository } from '../users/users.repository.js';
import { AuthErrors } from './auth.errors.js';
import {
  ACCESS_TOKEN_TTL_SECONDS,
  type AuthResponse,
  type LoginBody,
  type RegisterBody,
} from './auth.schemas.js';
import { LoginAttemptsService } from './login-attempts.service.js';
import { hashPassword, verifyPassword } from './password.js';
import { RefreshTokensRepository } from './refresh-tokens.repository.js';
import {
  hashRefreshToken,
  REFRESH_TOKEN_TTL_SECONDS,
  TokenService,
} from './token.service.js';

/** Who is calling, stored with each refresh token. */
export interface ClientInfo {
  /** Null when the socket closed before the address was read. */
  ip: string | null;
  userAgent: string | null;
}

/** The response body, plus the refresh token the controller puts in the cookie. */
export interface Session extends AuthResponse {
  refreshToken: string;
}

/**
 * Registration, sign-in, refresh and sign-out (AUTH-01 to AUTH-04,
 * architecture.md section 5.4, ADR-006). Throws `AppError`; knows nothing of
 * HTTP or cookies.
 */
@Injectable()
export class AuthService {
  /**
   * Verified when the email is unknown, so that answer takes as long as a
   * wrong password (api-spec.md POST /auth/login). Hashed once, lazily.
   */
  private dummyHash?: Promise<string>;

  constructor(
    private readonly users: UsersRepository,
    private readonly refreshTokens: RefreshTokensRepository,
    private readonly tokens: TokenService,
    private readonly loginAttempts: LoginAttemptsService,
  ) {}

  /** AUTH-01: creates the account and signs it in (AC5). */
  async register(body: RegisterBody, client: ClientInfo): Promise<Session> {
    let user: UserRow;
    try {
      user = await this.users.create({
        email: body.email,
        passwordHash: await hashPassword(body.password),
        role: body.role,
        fullName: body.fullName,
      });
    } catch (error) {
      // users.email is unique as citext: any case of a taken email (AC2).
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw AuthErrors.emailAlreadyExists();
      }
      throw error;
    }
    return this.startSession(user, randomUUID(), client);
  }

  /**
   * AUTH-02, checks in the order of api-spec.md: the failure counter first
   * (429 even with the right password), then the password (one 401 for an
   * unknown email and a wrong password), then the account status (403 only
   * to whoever knows the password, OQ-03). The attempt is counted before the
   * password is checked, so parallel requests can't exceed the limit; an
   * error in between leaves it counted.
   */
  async login(body: LoginBody, client: ClientInfo): Promise<Session> {
    const blockedFor = await this.loginAttempts.reserve(client.ip, body.email);
    if (blockedFor !== null) {
      throw AuthErrors.tooManyLoginAttempts(blockedFor);
    }

    const user = await this.users.findForSignIn(body.email);
    const passwordMatches = await verifyPassword(
      user?.passwordHash ?? (await this.getDummyHash()),
      body.password,
    );
    if (!user || !passwordMatches) {
      // Already counted by reserve().
      throw AuthErrors.invalidCredentials();
    }
    if (user.status === 'LOCKED') {
      // Not a failed sign-in: the password matched.
      await this.loginAttempts.release(client.ip, body.email);
      throw AuthErrors.accountLocked();
    }

    await this.loginAttempts.reset(client.ip, body.email);
    return this.startSession(user, randomUUID(), client);
  }

  /**
   * AUTH-03: spends the refresh token and issues the next one of its family.
   * A token that was already rotated is a stolen copy or a stale tab: every
   * session of the user ends (AC2, api-spec.md OQ-01).
   */
  async refresh(
    refreshToken: string | undefined,
    client: ClientInfo,
  ): Promise<Session> {
    if (!refreshToken) {
      throw AuthErrors.refreshTokenInvalid();
    }
    const stored = await this.refreshTokens.findByHash(
      hashRefreshToken(refreshToken),
    );
    if (!stored) {
      throw AuthErrors.refreshTokenInvalid();
    }
    if (stored.revokedAt) {
      if (stored.replacedById) {
        await this.refreshTokens.revokeAllForUser(stored.userId);
      }
      throw AuthErrors.refreshTokenInvalid();
    }
    if (stored.expiresAt <= new Date()) {
      throw AuthErrors.refreshTokenInvalid();
    }
    if (stored.user.status === 'LOCKED') {
      throw AuthErrors.accountLocked();
    }

    const next = this.tokens.newRefreshToken();
    const rotated = await this.refreshTokens.rotate(stored.id, {
      ...this.refreshTokenRow(stored.userId, stored.familyId, client),
      tokenHash: next.tokenHash,
    });
    if (!rotated) {
      await this.refreshTokens.revokeAllForUser(stored.userId);
      throw AuthErrors.refreshTokenInvalid();
    }
    return this.session(stored.user, next.token);
  }

  /**
   * AUTH-04: revokes the token if it is still active. Idempotent: no token,
   * an unknown or an already revoked one is not an error.
   */
  async logout(refreshToken: string | undefined): Promise<void> {
    if (refreshToken) {
      await this.refreshTokens.revokeByHash(hashRefreshToken(refreshToken));
    }
  }

  /** A new family: one sign-in (or registration). */
  private async startSession(
    user: UserRow,
    familyId: string,
    client: ClientInfo,
  ): Promise<Session> {
    const { token, tokenHash } = this.tokens.newRefreshToken();
    await this.refreshTokens.create({
      ...this.refreshTokenRow(user.id, familyId, client),
      tokenHash,
    });
    return this.session(user, token);
  }

  private refreshTokenRow(
    userId: string,
    familyId: string,
    client: ClientInfo,
  ) {
    return {
      userId,
      familyId,
      expiresAt: new Date(Date.now() + REFRESH_TOKEN_TTL_SECONDS * 1000),
      ip: client.ip,
      userAgent: client.userAgent,
    };
  }

  private async session(user: UserRow, refreshToken: string): Promise<Session> {
    const response: UserResponse = toUserResponse(user);
    return {
      accessToken: await this.tokens.signAccessToken(user),
      expiresIn: ACCESS_TOKEN_TTL_SECONDS,
      user: response,
      refreshToken,
    };
  }

  private getDummyHash(): Promise<string> {
    this.dummyHash ??= hashPassword(randomBytes(16).toString('hex'));
    return this.dummyHash;
  }
}
