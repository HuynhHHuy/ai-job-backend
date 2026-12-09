import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { REQUEST_ID_HEADER } from '../request-id.js';
import { AppError, ErrorDetail } from './app-error.js';

export interface ErrorBody {
  statusCode: number;
  code: string;
  message: string;
  details: ErrorDetail[];
  requestId: string;
  meta?: Record<string, unknown>;
}

/**
 * Codes for errors thrown by Nest itself, guards and the body parser
 * (`HttpException`), by HTTP status. Statuses not listed keep the generic
 * `HTTP_<status>` code; add them to api-spec.md section 2 when an endpoint
 * starts returning one on purpose.
 */
const CODE_BY_STATUS: Record<number, { code: string; message: string }> = {
  400: { code: 'VALIDATION_ERROR', message: 'Dữ liệu không hợp lệ' },
  401: { code: 'UNAUTHENTICATED', message: 'Bạn cần đăng nhập để tiếp tục' },
  403: {
    code: 'FORBIDDEN',
    message: 'Bạn không có quyền thực hiện thao tác này',
  },
  404: { code: 'NOT_FOUND', message: 'Không tìm thấy đường dẫn' },
  413: { code: 'PAYLOAD_TOO_LARGE', message: 'Dữ liệu gửi lên quá lớn' },
  429: {
    code: 'RATE_LIMITED',
    message: 'Bạn gửi quá nhiều yêu cầu, vui lòng thử lại sau',
  },
};

const INTERNAL = {
  code: 'INTERNAL_ERROR',
  message: 'Đã có lỗi xảy ra, vui lòng thử lại sau',
};

/**
 * Turns every error into the body of api-spec.md section 1.5. Unexpected
 * errors are logged with their stack and answered with a generic 500, so no
 * internal detail (stack, SQL, LLM output) reaches the client.
 */
@Catch()
export class HttpErrorFilter implements ExceptionFilter {
  private readonly logger = new Logger(HttpErrorFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const http = host.switchToHttp();
    const req = http.getRequest<Request & { id?: string }>();
    const res = http.getResponse<Response>();
    // Set by requestIdMiddleware, which runs before anything that can throw.
    const header = res.getHeader(REQUEST_ID_HEADER);
    const requestId = req.id ?? (typeof header === 'string' ? header : '');

    const body = this.toBody(exception, requestId);
    if (exception instanceof AppError) {
      res.set(exception.headers);
    }
    if (body.statusCode >= 500) {
      this.logger.error({ err: exception }, 'Unhandled error');
    }
    res.status(body.statusCode).json(body);
  }

  private toBody(exception: unknown, requestId: string): ErrorBody {
    if (exception instanceof AppError) {
      return {
        statusCode: exception.status,
        code: exception.code,
        message: exception.message,
        details: exception.details,
        requestId,
        ...(exception.meta ? { meta: exception.meta } : {}),
      };
    }
    if (exception instanceof HttpException) {
      const statusCode = exception.getStatus();
      const known =
        CODE_BY_STATUS[statusCode] ??
        (statusCode >= 500 ? INTERNAL : undefined);
      return {
        statusCode,
        code: known?.code ?? `HTTP_${statusCode}`,
        message: known?.message ?? exception.message,
        details: [],
        requestId,
      };
    }
    return {
      statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
      ...INTERNAL,
      details: [],
      requestId,
    };
  }
}
