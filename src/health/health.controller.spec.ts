import { Test } from '@nestjs/testing';
import { TerminusModule } from '@nestjs/terminus';
import type { Response } from 'express';
import { PrismaService } from '../prisma/prisma.service.js';
import { REDIS } from '../redis/redis.module.js';
import { StorageService } from '../storage/storage.service.js';
import { HealthController } from './health.controller.js';

describe('HealthController', () => {
  const queryRaw = vi.fn<(query: TemplateStringsArray) => Promise<unknown>>();
  const ping = vi.fn<() => Promise<string>>();
  const storagePing = vi.fn<() => Promise<void>>();
  let controller: HealthController;
  let res: { status: ReturnType<typeof vi.fn> };

  beforeEach(async () => {
    queryRaw.mockReset();
    ping.mockReset().mockResolvedValue('PONG');
    storagePing.mockReset().mockResolvedValue(undefined);
    const moduleRef = await Test.createTestingModule({
      imports: [TerminusModule.forRoot({ logger: false })],
      controllers: [HealthController],
      providers: [
        {
          provide: PrismaService,
          useValue: { $queryRaw: queryRaw },
        },
        { provide: REDIS, useValue: { ping } },
        { provide: StorageService, useValue: { ping: storagePing } },
      ],
    }).compile();
    controller = moduleRef.get(HealthController);
    res = { status: vi.fn() };
  });

  const ready = () => controller.ready(res as unknown as Response);

  it('answers liveness without touching the database', () => {
    expect(controller.live()).toEqual({ status: 'ok' });
    expect(queryRaw).not.toHaveBeenCalled();
  });

  it('is ready when the database answers', async () => {
    queryRaw.mockResolvedValue([{ '?column?': 1 }]);

    const result = await ready();

    expect(queryRaw.mock.calls[0][0].join('')).toBe('SELECT 1');
    expect(res.status).not.toHaveBeenCalled();
    expect(result).toMatchObject({
      status: 'ok',
      info: { database: { status: 'up' } },
    });
  });

  it('answers 503 in the terminus format when the database is down', async () => {
    queryRaw.mockRejectedValue(
      new Error('connect ECONNREFUSED 10.0.0.5:5432 password=secret'),
    );

    const result = await ready();

    expect(res.status).toHaveBeenCalledWith(503);
    expect(result).toMatchObject({
      status: 'error',
      error: { database: { status: 'down', message: 'Không kết nối được' } },
    });
    // No host or driver message in the body (api-spec.md section 3.10).
    expect(JSON.stringify(result)).not.toMatch(
      /10\.0\.0\.5|secret|ECONNREFUSED 10/,
    );
  });

  it('answers 503 when Redis is down', async () => {
    queryRaw.mockResolvedValue([{ '?column?': 1 }]);
    ping.mockRejectedValue(new Error('connect ECONNREFUSED'));

    const result = await ready();

    expect(res.status).toHaveBeenCalledWith(503);
    expect(result).toMatchObject({
      error: { redis: { status: 'down', message: 'Không kết nối được' } },
    });
  });

  it('answers 503 when storage is down', async () => {
    queryRaw.mockResolvedValue([{ '?column?': 1 }]);
    storagePing.mockRejectedValue(new Error('NoSuchBucket'));

    const result = await ready();

    expect(res.status).toHaveBeenCalledWith(503);
    expect(result).toMatchObject({
      error: { storage: { status: 'down', message: 'Không kết nối được' } },
    });
  });

  it('is down when the database is slower than the timeout', async () => {
    queryRaw.mockReturnValue(new Promise(() => {}));

    const result = await ready();

    expect(res.status).toHaveBeenCalledWith(503);
    expect(result).toMatchObject({
      error: { database: { status: 'down' } },
    });
  });
});
