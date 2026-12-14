import { HttpStatus } from '@nestjs/common';
import { AppError, type ErrorDetail } from '../common/errors/app-error.js';
import type { JobStatusValue } from './job.schemas.js';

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
  jobModified: () =>
    new AppError(
      HttpStatus.CONFLICT,
      'JOB_MODIFIED',
      'Tin vừa được thay đổi ở nơi khác, vui lòng tải lại và thử lại',
    ),
  validationError: (details: ErrorDetail[]) =>
    new AppError(
      HttpStatus.BAD_REQUEST,
      'VALIDATION_ERROR',
      'Dữ liệu không hợp lệ',
      { details },
    ),
  jobDeadlinePassed: () =>
    new AppError(
      HttpStatus.UNPROCESSABLE_ENTITY,
      'JOB_DEADLINE_PASSED',
      'Hạn nộp hồ sơ đã qua, vui lòng gia hạn trước khi đăng hoặc mở lại tin',
    ),
  invalidStatusTransition: (currentStatus: JobStatusValue) =>
    new AppError(
      HttpStatus.UNPROCESSABLE_ENTITY,
      'INVALID_STATUS_TRANSITION',
      'Không thể chuyển trạng thái tin tuyển dụng từ trạng thái hiện tại',
      { meta: { currentStatus } },
    ),
  jobHasApplications: () =>
    new AppError(
      HttpStatus.UNPROCESSABLE_ENTITY,
      'JOB_HAS_APPLICATIONS',
      'Tin đã có đơn ứng tuyển, chỉ có thể đóng tin thay vì xoá',
    ),
};
