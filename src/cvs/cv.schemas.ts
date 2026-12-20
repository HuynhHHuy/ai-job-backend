import { z } from 'zod';

/** Maximum CV PDF size: 5 MB (CV-01 AC1, api-spec.md section 1.7). */
export const MAX_CV_BYTES = 5 * 1024 * 1024;
/** Maximum non-hidden CVs per candidate (CV-01 AC2). */
export const MAX_ACTIVE_CVS = 5;
/** Daily reparse cap per CV (AI-01 AC4, api-spec.md section 3.6). */
export const MAX_REPARSE_PER_DAY = 3;

export const reparseCvResponseSchema = z
  .object({
    id: z.uuid(),
    aiStatus: z.literal('PENDING'),
  })
  .meta({ id: 'ReparseCvResponse' });

export type ReparseCvResponse = z.infer<typeof reparseCvResponseSchema>;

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

export const cvListResponseSchema = z
  .object({
    data: z.array(cvSummarySchema),
  })
  .meta({ id: 'CvListResponse' });

export type CvListResponse = z.infer<typeof cvListResponseSchema>;

/** Temporary structure of `cvs.parsed` (AI-01 AC1, OQ-17; finalized in S4-05). */
export const parsedCvSchema = z
  .object({
    fullName: z.string().nullable(),
    email: z.string().nullable(),
    phone: z.string().nullable(),
    summary: z.string().nullable(),
    skills: z.array(z.string()),
    experiences: z.array(
      z.object({
        company: z.string(),
        title: z.string(),
        startDate: z.string().nullable(),
        endDate: z.string().nullable(),
        description: z.string().nullable(),
      }),
    ),
    education: z.array(
      z.object({
        school: z.string(),
        degree: z.string().nullable(),
        major: z.string().nullable(),
        startDate: z.string().nullable(),
        endDate: z.string().nullable(),
      }),
    ),
    certifications: z.array(z.string()),
    languages: z.array(z.string()),
    totalYearsExperience: z.number().nullable(),
  })
  .meta({ id: 'ParsedCv' });

export type ParsedCv = z.infer<typeof parsedCvSchema>;

export const cvDetailSchema = cvSummarySchema
  .extend({
    parsed: parsedCvSchema.nullable(),
  })
  .meta({ id: 'CvDetail' });

export type CvDetailResponse = z.infer<typeof cvDetailSchema>;

export const cvDownloadUrlResponseSchema = z
  .object({
    url: z.url(),
    expiresAt: z.iso.datetime(),
  })
  .meta({ id: 'CvDownloadUrlResponse' });

export type CvDownloadUrlResponse = z.infer<typeof cvDownloadUrlResponseSchema>;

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

export interface CvDetailRow extends CvRow {
  parsed: unknown;
}

export interface CvFileRow {
  id: string;
  fileKey: string;
  fileName: string;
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

export function toCvDetail(row: CvDetailRow): CvDetailResponse {
  const parsed =
    row.aiStatus === 'DONE' && row.parsed !== null
      ? parsedCvSchema.safeParse(row.parsed)
      : null;
  return {
    ...toCvSummary(row),
    parsed: parsed?.success ? parsed.data : null,
  };
}
