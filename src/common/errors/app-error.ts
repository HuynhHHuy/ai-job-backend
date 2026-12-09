export interface ErrorDetail {
  /** Path in the body, query or params, e.g. `requiredSkills.2`. */
  field: string;
  message: string;
}

export interface AppErrorOptions {
  details?: ErrorDetail[];
  /** Machine-readable data for codes that define it, e.g. `{ currentStatus }`. */
  meta?: Record<string, unknown>;
  /** Response headers sent with the error, e.g. `Retry-After` on a 429. */
  headers?: Record<string, string>;
}

/**
 * An error with a stable code from api-spec.md section 2. Services throw it
 * instead of `HttpException` (architecture.md section 3.2); `HttpErrorFilter`
 * turns it into the error body of api-spec.md section 1.5.
 */
export class AppError extends Error {
  readonly details: ErrorDetail[];
  readonly meta?: Record<string, unknown>;
  readonly headers: Record<string, string>;

  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    options: AppErrorOptions = {},
  ) {
    super(message);
    this.name = 'AppError';
    this.details = options.details ?? [];
    this.meta = options.meta;
    this.headers = options.headers ?? {};
  }
}
