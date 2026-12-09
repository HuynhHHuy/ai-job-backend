import type { ExecutionContext } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import type { AuthUser } from '../decorators/current-user.decorator.js';
import { IS_PUBLIC } from '../decorators/public.decorator.js';
import { ROLES } from '../decorators/roles.decorator.js';
import type { TokenService } from '../token.service.js';
import { JwtAuthGuard } from './jwt-auth.guard.js';
import { OriginGuard } from './origin.guard.js';
import { RolesGuard } from './roles.guard.js';

function context(
  request: Record<string, unknown>,
  metadata: Record<string, unknown> = {},
): { ctx: ExecutionContext; reflector: Reflector } {
  const handler = () => undefined;
  const reflector = new Reflector();
  vi.spyOn(reflector, 'getAllAndOverride').mockImplementation(
    (key: unknown) => metadata[key as string],
  );
  const ctx = {
    getHandler: () => handler,
    getClass: () => class {},
    switchToHttp: () => ({ getRequest: () => request }),
  } as unknown as ExecutionContext;
  return { ctx, reflector };
}

const candidate: AuthUser = {
  id: '01a259ee-69d4-76ea-96b4-df8aeeb9cff8',
  role: 'CANDIDATE',
};

describe('JwtAuthGuard', () => {
  const tokens = (user: AuthUser | null) =>
    ({
      verifyAccessToken: vi.fn().mockResolvedValue(user),
    }) as unknown as TokenService;

  it('lets @Public() routes through without a token', async () => {
    const { ctx, reflector } = context({ headers: {} }, { [IS_PUBLIC]: true });
    await expect(
      new JwtAuthGuard(reflector, tokens(null)).canActivate(ctx),
    ).resolves.toBe(true);
  });

  it.each([
    ['no header', undefined],
    ['another scheme', 'Basic abc'],
    ['an empty bearer', 'Bearer '],
  ])('answers UNAUTHENTICATED with %s', async (_case, authorization) => {
    const { ctx, reflector } = context({ headers: { authorization } });
    await expect(
      new JwtAuthGuard(reflector, tokens(candidate)).canActivate(ctx),
    ).rejects.toMatchObject({ status: 401, code: 'UNAUTHENTICATED' });
  });

  it('answers UNAUTHENTICATED when the token does not verify', async () => {
    const { ctx, reflector } = context({
      headers: { authorization: 'Bearer bad' },
    });
    await expect(
      new JwtAuthGuard(reflector, tokens(null)).canActivate(ctx),
    ).rejects.toMatchObject({ code: 'UNAUTHENTICATED' });
  });

  it('puts the verified user on the request', async () => {
    const request: Record<string, unknown> = {
      headers: { authorization: 'Bearer good' },
    };
    const { ctx, reflector } = context(request);

    await new JwtAuthGuard(reflector, tokens(candidate)).canActivate(ctx);

    expect(request.user).toEqual(candidate);
  });
});

describe('RolesGuard', () => {
  it('allows every role when @Roles() is absent', () => {
    const { ctx, reflector } = context({ user: candidate });
    expect(new RolesGuard(reflector).canActivate(ctx)).toBe(true);
  });

  it('allows a listed role and refuses others with FORBIDDEN', () => {
    const allowed = context({ user: candidate }, { [ROLES]: ['CANDIDATE'] });
    expect(new RolesGuard(allowed.reflector).canActivate(allowed.ctx)).toBe(
      true,
    );

    const refused = context({ user: candidate }, { [ROLES]: ['ADMIN'] });
    expect(() =>
      new RolesGuard(refused.reflector).canActivate(refused.ctx),
    ).toThrow(expect.objectContaining({ status: 403, code: 'FORBIDDEN' }));
  });
});

describe('OriginGuard', () => {
  const guard = new OriginGuard({
    get: () => ['http://localhost:3001'],
  } as unknown as ConfigService<never, true>);

  it('allows a listed Origin', () => {
    const { ctx } = context({ headers: { origin: 'http://localhost:3001' } });
    expect(guard.canActivate(ctx)).toBe(true);
  });

  it.each([undefined, 'http://localhost:3000', 'null'])(
    'refuses Origin %s with ORIGIN_NOT_ALLOWED',
    (origin) => {
      const { ctx } = context({ headers: { origin } });
      expect(() => guard.canActivate(ctx)).toThrow(
        expect.objectContaining({ status: 403, code: 'ORIGIN_NOT_ALLOWED' }),
      );
    },
  );
});
