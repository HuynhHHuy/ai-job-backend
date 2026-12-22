import {
  Injectable,
  type CallHandler,
  type ExecutionContext,
  type NestInterceptor,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import multer, { MulterError } from 'multer';
import type { Observable } from 'rxjs';
import { MAX_CV_BYTES } from './cv.schemas.js';
import { CvsErrors } from './cvs.errors.js';

const uploadSinglePdf = multer({
  storage: multer.memoryStorage(),
  // Browsers send the file name as UTF-8; multer assumes latin1.
  defParamCharset: 'utf8',
  limits: {
    fileSize: MAX_CV_BYTES,
    files: 1,
    fields: 0,
  },
}).single('file');

/**
 * Parses `multipart/form-data` with a single `file` field capped at 5 MB at
 * the streaming parser layer (api-spec.md section 1.7). Runs after global
 * JWT and Roles guards so unauthorized callers cannot upload bytes.
 */
@Injectable()
export class PdfUploadInterceptor implements NestInterceptor {
  async intercept(
    context: ExecutionContext,
    next: CallHandler,
  ): Promise<Observable<unknown>> {
    const http = context.switchToHttp();
    const req = http.getRequest<Request>();
    const res = http.getResponse<Response>();

    await new Promise<void>((resolve, reject) => {
      uploadSinglePdf(req, res, (err: unknown) => {
        if (!err) {
          resolve();
          return;
        }
        if (err instanceof MulterError) {
          if (err.code === 'LIMIT_FILE_SIZE') {
            reject(CvsErrors.fileTooLarge());
            return;
          }
          reject(
            CvsErrors.invalidUpload(
              'Chỉ chấp nhận đúng một trường file trong multipart/form-data',
            ),
          );
          return;
        }
        reject(
          CvsErrors.invalidUpload('Không thể đọc dữ liệu multipart/form-data'),
        );
      });
    });

    return next.handle();
  }
}
