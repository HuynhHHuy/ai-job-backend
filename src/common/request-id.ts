import { ulid } from 'ulid';
import type { IncomingMessage, ServerResponse } from 'node:http';

export const REQUEST_ID_HEADER = 'x-request-id';

const VALID_REQUEST_ID = /^[A-Za-z0-9._-]{1,128}$/;

/**
 * Reuses the caller's `x-request-id` when it is well formed (≤ 128 characters
 * from `[A-Za-z0-9._-]`), otherwise generates a ULID (api-spec.md section 1.6).
 * The value lands in logs and response headers, so anything else is dropped.
 */
export function resolveRequestId(
  incoming: string | string[] | undefined,
): string {
  const value = Array.isArray(incoming) ? incoming[0] : incoming;
  return value !== undefined && VALID_REQUEST_ID.test(value) ? value : ulid();
}

/**
 * Express middleware registered before the body parser (`setupApp`), so even
 * requests it rejects (malformed JSON, 413) and paths outside `/api/v1` carry
 * the id in `req.id` and the `x-request-id` response header.
 */
export function requestIdMiddleware(
  req: IncomingMessage & { id?: string },
  res: ServerResponse,
  next: () => void,
): void {
  req.id = resolveRequestId(req.headers[REQUEST_ID_HEADER]);
  res.setHeader(REQUEST_ID_HEADER, req.id);
  next();
}
