import { HttpStatus } from '@nestjs/common';
import { AppError } from '../common/errors/app-error.js';

/** Errors of the cvs module (api-spec.md section 2.1, 3.6). */
export const CvsErrors = {
  fileTooLarge: () =>
    new AppError(
      HttpStatus.PAYLOAD_TOO_LARGE,
      'FILE_TOO_LARGE',
      'File vượt quá dung lượng tối đa 5 MB',
    ),
  invalidFileType: () =>
    new AppError(
      HttpStatus.BAD_REQUEST,
      'INVALID_FILE_TYPE',
      'Chỉ chấp nhận file PDF hợp lệ',
    ),
  cvLimitReached: () =>
    new AppError(
      HttpStatus.UNPROCESSABLE_ENTITY,
      'CV_LIMIT_REACHED',
      'Bạn chỉ được lưu tối đa 5 CV',
    ),
  cvNotFound: () =>
    new AppError(HttpStatus.NOT_FOUND, 'CV_NOT_FOUND', 'Không tìm thấy CV'),
  invalidUpload: (message: string) =>
    new AppError(
      HttpStatus.BAD_REQUEST,
      'VALIDATION_ERROR',
      'Dữ liệu không hợp lệ',
      { details: [{ field: 'file', message }] },
    ),
};
