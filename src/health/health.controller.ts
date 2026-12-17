import {
  Controller,
  Get,
  Inject,
  Logger,
  Res,
  ServiceUnavailableException,
} from '@nestjs/common';
import {
  HealthCheckResult,
  HealthCheckService,
  HealthIndicatorService,
} from '@nestjs/terminus';
import type { Response } from 'express';
import type { Redis } from 'ioredis';
import { Public } from '../auth/decorators/public.decorator.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { REDIS } from '../redis/redis.module.js';
import { StorageService } from '../storage/storage.service.js';

/**
 * Probes for the platform and uptime checks (api-spec.md section 3.10,
 * NFR-12). Outside the /api/v1 prefix (setupApp). Not in the error format of
 * section 1.5: `/health/ready` answers with terminus's own body.
 * Public: probes carry no token. When the throttler arrives (S7-07), add
 * `@SkipThrottle()`.
 */
@Public()
@Controller('health')
export class HealthController {
  private readonly logger = new Logger(HealthController.name);

  constructor(
    private readonly health: HealthCheckService,
    private readonly indicators: HealthIndicatorService,
    private readonly prisma: PrismaService,
    @Inject(REDIS) private readonly redis: Redis,
    private readonly storage: StorageService,
  ) {}

  /** Liveness: the process answers. Checks no dependency. */
  @Get()
  live(): { status: 'ok' } {
    return { status: 'ok' };
  }

  /** Readiness: 200 when database, Redis, and object storage answer, 503 otherwise. */
  @Get('ready')
  async ready(
    @Res({ passthrough: true }) res: Response,
  ): Promise<HealthCheckResult> {
    try {
      return await this.health.check([
        () =>
          this.indicators
            .check('database')
            // Not terminus's PrismaHealthIndicator: it sends a MongoDB ping
            // first and falls back to SQL only after that one fails.
            .attempt(async () => {
              await this.prisma.$queryRaw`SELECT 1`;
            })
            .withTimeout(1000)
            .withFailureData((error) => this.hideCause('database', error)),
        () =>
          this.indicators
            .check('redis')
            .attempt(async () => {
              await this.redis.ping();
            })
            .withTimeout(1000)
            .withFailureData((error) => this.hideCause('redis', error)),
        () =>
          this.indicators
            .check('storage')
            .attempt(async () => {
              await this.storage.ping();
            })
            .withTimeout(1000)
            .withFailureData((error) => this.hideCause('storage', error)),
      ]);
    } catch (error) {
      if (error instanceof ServiceUnavailableException) {
        // terminus throws its result (status "error" or "shutting_down").
        res.status(error.getStatus());
        return error.getResponse() as HealthCheckResult;
      }
      throw error;
    }
  }

  /** The body must not reveal hosts or driver errors: log them instead. */
  private hideCause(key: string, error: unknown): { message: string } {
    this.logger.warn({ err: error, check: key }, 'Readiness check failed');
    return { message: 'Không kết nối được' };
  }
}
