import {
  Inject,
  Logger,
  Module,
  type OnApplicationShutdown,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Redis } from 'ioredis';
import type { Env } from '../config/env.schema.js';

/** Injection token of the app's Redis client: `@Inject(REDIS) redis: Redis`. */
export const REDIS = Symbol('REDIS');

/**
 * One Redis connection per process, for business counters (login attempts
 * now; AI limits later). Like Prisma, it connects on the first command, so
 * the API still boots while Redis is down. Commands wait in the offline
 * queue while it connects, and fail after one reconnection attempt
 * (`maxRetriesPerRequest: 1`) rather than hang while Redis is down.
 */
@Module({
  providers: [
    {
      provide: REDIS,
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) => {
        const logger = new Logger('Redis');
        const redis = new Redis(config.get('REDIS_URL', { infer: true }), {
          lazyConnect: true,
          maxRetriesPerRequest: 1,
        });
        // Without a listener, ioredis prints every connection error raw.
        redis.on('error', (err: Error) => {
          logger.warn({ err }, 'Redis connection error');
        });
        return redis;
      },
    },
  ],
  exports: [REDIS],
})
export class RedisModule implements OnApplicationShutdown {
  constructor(@Inject(REDIS) private readonly redis: Redis) {}

  async onApplicationShutdown(): Promise<void> {
    if (this.redis.status === 'ready') {
      await this.redis.quit();
    } else {
      this.redis.disconnect();
    }
  }
}
