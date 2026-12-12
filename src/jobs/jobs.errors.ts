import { HttpStatus } from '@nestjs/common';
import { AppError, type ErrorDetail } from '../common/errors/app-error.js';

/** Errors of the jobs module (api-spec.md section 2.1, 3.4). */
export const JobsErrors = {
  companyRequired: () =>
    new AppError(
      HttpStatus.UNPROCESSABLE_ENTITY,
      'COMPANY_REQUIRED',
      'Bạn cần tạo thông tin công ty trước khi đăng tin',
    ),
  jobNotFound: () =>
    new AppError(
      HttpStatus.NOT_FOUND,
      'JOB_NOT_FOUND',
      'Không tìm thấy tin tuyển dụng',
    ),
  validationError: (details: ErrorDetail[]) =>
    new AppError(
      HttpStatus.BAD_REQUEST,
      'VALIDATION_ERROR',
      'Dữ liệu không hợp lệ',
      { details },
    ),
};
