import { z } from 'zod';

/** Maximum CV PDF size: 5 MB (CV-01 AC1, api-spec.md section 1.7). */
export const MAX_CV_BYTES = 5 * 1024 * 1024;
/** Maximum non-hidden CVs per candidate (CV-01 AC2). */
export const MAX_ACTIVE_CVS = 5;

export const cvIdParamSchema = z.uuid();

export const aiStatusSchema = z.enum([
  'PENDING',
  'PROCESSING',
  'DONE',
  'FAILED',
]);
export type AiStatusValue = z.infer<typeof aiStatusSchema>;

export const aiErrorCodeSchema = z.enum([
  'AI_CV_NO_TEXT',
  'AI_FAILED',
  'AI_CV_NOT_PARSED',
]);
export type AiErrorCodeValue = z.infer<typeof aiErrorCodeSchema>;

export const aiErrorSchema = z
  .object({
    code: aiErrorCodeSchema,
    message: z.string(),
  })
  .meta({ id: 'AiError' });

/** `CvSummary` of api-spec.md section 3.6; never exposes `fileKey` or `rawText`. */
export const cvSummarySchema = z
  .object({
    id: z.uuid(),
    fileName: z.string(),
    fileSize: z.number().int(),
    isDefault: z.boolean(),
    aiStatus: aiStatusSchema,
    aiError: aiErrorSchema.nullable(),
    canReparse: z.boolean(),
    createdAt: z.iso.datetime(),
    aiUpdatedAt: z.iso.datetime().nullable(),
  })
  .meta({ id: 'CvSummary' });

export type CvSummaryResponse = z.infer<typeof cvSummarySchema>;

/** Request body of `PATCH /cvs/:id` (CV-01 AC2, api-spec.md section 3.6). */
export const setDefaultCvSchema = z
  .strictObject({
    isDefault: z.literal(true),
  })
  .meta({ id: 'SetDefaultCvBody' });

export type SetDefaultCvBody = z.infer<typeof setDefaultCvSchema>;

export interface CvRow {
  id: string;
  fileName: string;
  fileSize: number;
  isDefault: boolean;
  aiStatus: AiStatusValue;
  aiError: string | null;
  aiErrorCode: string | null;
  createdAt: Date;
  aiUpdatedAt: Date | null;
}

export function toCvSummary(row: CvRow): CvSummaryResponse {
  const isFailed = row.aiStatus === 'FAILED';
  const parsedCode = aiErrorCodeSchema.safeParse(row.aiErrorCode);
  return {
    id: row.id,
    fileName: row.fileName,
    fileSize: row.fileSize,
    isDefault: row.isDefault,
    aiStatus: row.aiStatus,
    aiError:
      isFailed && parsedCode.success && row.aiError
        ? { code: parsedCode.data, message: row.aiError }
        : null,
    // AI-01 AC2, AC4: scanned image PDFs cannot be reparsed.
    canReparse: isFailed && row.aiErrorCode !== 'AI_CV_NO_TEXT',
    createdAt: row.createdAt.toISOString(),
    aiUpdatedAt: row.aiUpdatedAt ? row.aiUpdatedAt.toISOString() : null,
  };
}
