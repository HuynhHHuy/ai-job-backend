import { HttpStatus } from '@nestjs/common';
import { AppError } from '../common/errors/app-error.js';

/** Errors of the companies module (api-spec.md section 2.1, 3.3). */
export const CompaniesErrors = {
  companyNotFound: () =>
    new AppError(
      HttpStatus.NOT_FOUND,
      'COMPANY_NOT_FOUND',
      'Bạn chưa tạo thông tin công ty',
    ),
  companyAlreadyExists: () =>
    new AppError(
      HttpStatus.CONFLICT,
      'COMPANY_ALREADY_EXISTS',
      'Bạn đã tạo thông tin công ty',
    ),
};
