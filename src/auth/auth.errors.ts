import { HttpStatus } from '@nestjs/common';
import { AppError } from '../common/errors/app-error.js';

/** Errors of the auth module (api-spec.md section 2.1). */
export const AuthErrors = {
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
};
