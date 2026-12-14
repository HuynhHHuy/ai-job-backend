import {
  ArgumentMetadata,
  HttpStatus,
  Injectable,
  StandardSchemaValidationPipe,
} from '@nestjs/common';
import type { StandardSchemaV1 } from '@standard-schema/spec';
import { AppError, ErrorDetail } from '../errors/app-error.js';

/** PostgreSQL text cannot hold NUL: letting it through ends in a 500. */
function hasNul(value: unknown): boolean {
  if (typeof value === 'string') return value.includes('\0');
  return (
    typeof value === 'object' &&
    value !== null &&
    Object.values(value).some(hasNul)
  );
}

class SchemaIssues {
  constructor(readonly issues: readonly StandardSchemaV1.Issue[]) {}
}

/**
 * `StandardSchemaValidationPipe` that answers `400 VALIDATION_ERROR` with one
 * `details` entry per issue (api-spec.md section 1.5). `field` is the issue's
 * path, prefixed with the parameter name for `@Param('id')`, `@Query('page')`.
 */
@Injectable()
export class SchemaValidationPipe extends StandardSchemaValidationPipe {
  constructor() {
    super({
      exceptionFactory: (issues: readonly StandardSchemaV1.Issue[]) =>
        new SchemaIssues(issues),
    });
  }

  override async transform<T = unknown>(
    value: T,
    metadata: ArgumentMetadata,
  ): Promise<T> {
    try {
      const parsed = await super.transform(value, metadata);
      // Checked after parsing, so the walk is only as deep as the schema.
      if (metadata.schema && hasNul(parsed)) {
        const bad =
          typeof parsed === 'object'
            ? Object.entries(parsed as object).filter(([, v]) => hasNul(v))
            : [[undefined]];
        throw validationError(
          bad.map(([key]) => ({
            path: key === undefined ? [] : [key as string],
            message: 'Không được chứa ký tự NUL',
          })),
          metadata.data,
        );
      }
      return parsed;
    } catch (error) {
      if (error instanceof SchemaIssues) {
        throw validationError(error.issues, metadata.data);
      }
      throw error;
    }
  }
}

export function validationError(
  issues: readonly StandardSchemaV1.Issue[],
  paramName?: string,
): AppError {
  const details: ErrorDetail[] = issues.map((issue) => {
    const path = (issue.path ?? []).map((segment) =>
      String(typeof segment === 'object' ? segment.key : segment),
    );
    return {
      field: [...(paramName ? [paramName] : []), ...path].join('.'),
      message: issue.message,
    };
  });
  return new AppError(
    HttpStatus.BAD_REQUEST,
    'VALIDATION_ERROR',
    'Dữ liệu không hợp lệ',
    { details },
  );
}
