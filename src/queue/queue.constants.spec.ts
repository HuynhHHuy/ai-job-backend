import { describe, expect, it } from 'vitest';
import {
  buildJobId,
  DEFAULT_JOB_OPTIONS,
  parseBullConnection,
  QUEUE_NAMES,
} from './queue.constants.js';

describe('queue.constants', () => {
  it('defines all 6 queues with bounded retention defaults', () => {
    expect(Object.values(QUEUE_NAMES)).toEqual([
      'cv-parse',
      'application-score',
      'job-embed',
      'cv-suggest',
      'email',
      'maintenance',
    ]);
    expect(DEFAULT_JOB_OPTIONS.removeOnComplete).toBeDefined();
    expect(DEFAULT_JOB_OPTIONS.removeOnFail).toBeDefined();
  });

  it('builds BullMQ-safe job IDs without colons', () => {
    expect(buildJobId('email', 'noti-01', 'abc-123')).toBe(
      'email-noti-01-abc-123',
    );
    expect(buildJobId('cv:parse', 'id: 42')).toBe('cv_parse-id_42');
    expect(buildJobId('a:b:c')).not.toContain(':');
    expect(() => buildJobId('   ', '')).toThrow();
  });

  it('parses redis:// and rediss:// URLs with lazyConnect and maxRetriesPerRequest=null', () => {
    expect(parseBullConnection('redis://localhost:6379/2')).toEqual({
      host: 'localhost',
      port: 6379,
      db: 2,
      maxRetriesPerRequest: null,
      enableReadyCheck: false,
      lazyConnect: true,
    });

    expect(
      parseBullConnection('rediss://user:s%40cret@redis.internal:6380/0'),
    ).toEqual({
      host: 'redis.internal',
      port: 6380,
      username: 'user',
      password: 's@cret',
      db: 0,
      tls: {},
      maxRetriesPerRequest: null,
      enableReadyCheck: false,
      lazyConnect: true,
    });
  });
});
