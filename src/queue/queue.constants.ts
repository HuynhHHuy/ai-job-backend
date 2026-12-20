import type { ConnectionOptions, DefaultJobOptions } from 'bullmq';

/** BullMQ queue names across API and worker processes (architecture.md 5.2). */
export const QUEUE_NAMES = {
  CV_PARSE: 'cv-parse',
  APPLICATION_SCORE: 'application-score',
  JOB_EMBED: 'job-embed',
  CV_SUGGEST: 'cv-suggest',
  EMAIL: 'email',
  MAINTENANCE: 'maintenance',
} as const;

export type QueueName = (typeof QUEUE_NAMES)[keyof typeof QUEUE_NAMES];

/** Shared retention & retry defaults so Redis memory stays bounded (S3-05). */
export const DEFAULT_JOB_OPTIONS: DefaultJobOptions = {
  attempts: 3,
  backoff: { type: 'exponential', delay: 2_000 },
  removeOnComplete: { age: 24 * 3_600, count: 1_000 },
  removeOnFail: { age: 7 * 24 * 3_600, count: 5_000 },
};

/**
 * Builds a deterministic BullMQ custom jobId. BullMQ forbids `:` in jobIds,
 * so any colon or whitespace is replaced and empty segments are rejected.
 */
export function buildJobId(...parts: readonly string[]): string {
  const cleaned = parts
    .map((part) => part.trim().replaceAll(/[:\s]+/g, '_'))
    .filter((part) => part.length > 0);
  if (cleaned.length === 0) {
    throw new Error('Job ID must contain at least one non-empty part');
  }
  return cleaned.join('-');
}

/**
 * Converts `REDIS_URL` into BullMQ's connection options. `lazyConnect: true`
 * keeps `openapi:export` and unit tests from opening a socket at module boot;
 * `maxRetriesPerRequest: null` is required by BullMQ blocking commands.
 */
export function parseBullConnection(redisUrl: string): ConnectionOptions {
  const parsed = new URL(redisUrl);
  const dbPath = parsed.pathname.replace(/^\//, '');
  const db = dbPath.length > 0 ? Number.parseInt(dbPath, 10) : 0;

  return {
    host: parsed.hostname,
    port: parsed.port ? Number.parseInt(parsed.port, 10) : 6379,
    ...(parsed.username
      ? { username: decodeURIComponent(parsed.username) }
      : {}),
    ...(parsed.password
      ? { password: decodeURIComponent(parsed.password) }
      : {}),
    ...(Number.isInteger(db) && db >= 0 ? { db } : {}),
    ...(parsed.protocol === 'rediss:' ? { tls: {} } : {}),
    maxRetriesPerRequest: null,
    enableReadyCheck: false,
    lazyConnect: true,
  };
}
