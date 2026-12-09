import {
  ArgumentMetadata,
  HttpStatus,
  Injectable,
  StandardSchemaValidationPipe,
} from '@nestjs/common';
import type { StandardSchemaV1 } from '@standard-schema/spec';
import { AppError, ErrorDetail } from '../errors/app-error.js';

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
      return await super.transform(value, metadata);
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
