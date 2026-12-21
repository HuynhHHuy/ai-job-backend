import { AppError } from '../common/errors/app-error.js';
import type { ApplicationStatus } from '../generated/prisma/enums.js';

/** Domain error constructors for the applications module (api-spec.md 3.7). */
export const ApplicationsErrors = {
  jobNotFound: () => new AppError(404, 'JOB_NOT_FOUND', 'Không tìm thấy tin tuyển dụng'),

  jobNotOpen: () =>
    new AppError(
      422,
      'JOB_NOT_OPEN',
      'Tin tuyển dụng đã đóng hoặc hết hạn nhận hồ sơ',
    ),

  cvNotFound: () => new AppError(404, 'CV_NOT_FOUND', 'Không tìm thấy CV'),

  alreadyApplied: () =>
    new AppError(
      409,
      'ALREADY_APPLIED',
      'Bạn đã nộp đơn cho tin tuyển dụng này',
    ),

  applicationNotFound: () =>
    new AppError(404, 'APPLICATION_NOT_FOUND', 'Không tìm thấy đơn ứng tuyển'),

  invalidStatusTransition: (currentStatus: ApplicationStatus) =>
    new AppError(
      422,
      'INVALID_STATUS_TRANSITION',
      'Không thể chuyển trạng thái đơn từ trạng thái hiện tại',
      { meta: { currentStatus } },
    ),

  aiTaskInProgress: () =>
    new AppError(
      422,
      'AI_TASK_IN_PROGRESS',
      'Đơn ứng tuyển đang trong hàng đợi hoặc đang được AI chấm điểm',
    ),

  rescoreLimitReached: () =>
    new AppError(
      429,
      'RESCORE_LIMIT_REACHED',
      'Đã vượt quá giới hạn 3 lần chấm lại mỗi ngày cho đơn này',
    ),

  rescoreAllLimitReached: () =>
    new AppError(
      429,
      'RESCORE_ALL_LIMIT_REACHED',
      'Chỉ được chấm lại tất cả đơn của một tin tối đa 1 lần mỗi ngày',
    ),
};
