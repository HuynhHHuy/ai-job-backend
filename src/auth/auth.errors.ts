import { HttpStatus } from '@nestjs/common';
import { AppError } from '../common/errors/app-error.js';

/** Errors of the auth module (api-spec.md section 2.1). */
export const AuthErrors = {
  unauthenticated: () =>
    new AppError(
      HttpStatus.UNAUTHORIZED,
      'UNAUTHENTICATED',
      'Bạn cần đăng nhập để tiếp tục',
    ),
  forbidden: () =>
    new AppError(
      HttpStatus.FORBIDDEN,
      'FORBIDDEN',
      'Bạn không có quyền thực hiện thao tác này',
    ),
  emailAlreadyExists: () =>
    new AppError(
      HttpStatus.CONFLICT,
      'EMAIL_ALREADY_EXISTS',
      'Email đã được đăng ký',
      { details: [{ field: 'email', message: 'Email đã được đăng ký' }] },
    ),
  invalidCredentials: () =>
    new AppError(
      HttpStatus.UNAUTHORIZED,
      'INVALID_CREDENTIALS',
      'Email hoặc mật khẩu không đúng',
    ),
  accountLocked: () =>
    new AppError(
      HttpStatus.FORBIDDEN,
      'ACCOUNT_LOCKED',
      'Tài khoản đã bị khoá',
    ),
  tooManyLoginAttempts: (retryAfterSeconds: number) =>
    new AppError(
      HttpStatus.TOO_MANY_REQUESTS,
      'TOO_MANY_LOGIN_ATTEMPTS',
      'Bạn đã đăng nhập sai quá nhiều lần, vui lòng thử lại sau',
      { headers: { 'Retry-After': String(retryAfterSeconds) } },
    ),
  refreshTokenInvalid: () =>
    new AppError(
      HttpStatus.UNAUTHORIZED,
      'REFRESH_TOKEN_INVALID',
      'Phiên đăng nhập đã hết hạn, vui lòng đăng nhập lại',
    ),
  originNotAllowed: () =>
    new AppError(
      HttpStatus.FORBIDDEN,
      'ORIGIN_NOT_ALLOWED',
      'Yêu cầu không đến từ trang web được phép',
    ),
};
