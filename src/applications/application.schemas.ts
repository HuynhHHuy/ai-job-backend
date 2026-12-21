import { z } from 'zod';
import {
  computeJobContentHash,
  storedMatchResultSchema,
  type MatchJobInput,
} from '../ai/prompts/application-match.prompt.js';
import {
  aiErrorCodeSchema,
  aiErrorSchema,
  aiStatusSchema,
  parsedCvSchema,
} from '../cvs/cv.schemas.js';
import type {
  AiStatus,
  ApplicationStatus,
  UserRole,
} from '../generated/prisma/enums.js';

export const applicationStatusSchema = z.enum([
  'SUBMITTED',
  'REVIEWING',
  'SHORTLISTED',
  'HIRED',
  'REJECTED',
  'WITHDRAWN',
]);

export type ApplicationStatusValue = z.infer<typeof applicationStatusSchema>;

export const fitLevelSchema = z.enum(['HIGH', 'MEDIUM', 'LOW']);

export const candidateFitSchema = z.object({
  level: fitLevelSchema,
  missingRequiredSkills: z.array(z.string()),
  missingNiceToHaveSkills: z.array(z.string()),
});

/**
 * `CandidateApplication` of api-spec.md section 3.7 (APP-02).
 * Separate mapper from recruiter views so `matchScore`, `aiStatus`, `aiError`,
 * `subScores`, `strengths`, `gaps`, `matchedSkills`, and `summary` never leak.
 */
export const candidateApplicationSchema = z
  .object({
    id: z.uuid(),
    job: z.object({
      id: z.uuid(),
      title: z.string(),
      companyName: z.string(),
    }),
    cv: z.object({
      id: z.uuid(),
      fileName: z.string(),
    }),
    coverLetter: z.string().nullable(),
    status: applicationStatusSchema,
    fit: candidateFitSchema.nullable(),
    createdAt: z.iso.datetime(),
    updatedAt: z.iso.datetime(),
  })
  .meta({ id: 'CandidateApplication' });

export type CandidateApplicationResponse = z.infer<
  typeof candidateApplicationSchema
>;

export const candidateApplicationListResponseSchema = z
  .object({
    data: z.array(candidateApplicationSchema),
    meta: z.object({
      page: z.number().int().min(1),
      pageSize: z.number().int().min(1),
      total: z.number().int().min(0),
    }),
  })
  .meta({ id: 'CandidateApplicationListResponse' });

export type CandidateApplicationListResponse = z.infer<
  typeof candidateApplicationListResponseSchema
>;

/** Body of `POST /jobs/:jobId/applications` (APP-01). */
export const submitApplicationBodySchema = z
  .strictObject({
    cvId: z.uuid(),
    coverLetter: z.string().trim().max(2000).nullable().optional(),
  })
  .meta({ id: 'SubmitApplicationBody' });

export type SubmitApplicationBody = z.infer<typeof submitApplicationBodySchema>;

const optionalQueryInt = (min: number, max: number) =>
  z.preprocess(
    (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
    z.coerce.number().int().min(min).max(max).optional(),
  );

/** Query of `GET /me/applications` (APP-02). */
export const myApplicationsQuerySchema = z
  .strictObject({
    page: optionalQueryInt(1, 10_000),
    pageSize: optionalQueryInt(1, 100),
    status: z.preprocess(
      (value) => (value === '' ? undefined : value),
      applicationStatusSchema.optional(),
    ),
  })
  .meta({ id: 'MyApplicationsQuery' });

export type MyApplicationsQuery = z.infer<typeof myApplicationsQuerySchema>;

export const MAX_SINGLE_RESCORE_PER_DAY = 3;
export const MAX_JOB_RESCORE_ALL_PER_DAY = 1;

export const rescoreApplicationResponseSchema = z
  .object({
    id: z.uuid(),
    aiStatus: z.literal('PENDING'),
  })
  .meta({ id: 'RescoreApplicationResponse' });

export type RescoreApplicationResponse = z.infer<
  typeof rescoreApplicationResponseSchema
>;

export const rescoreJobApplicationsResponseSchema = z
  .object({
    queuedCount: z.number().int().min(0),
  })
  .meta({ id: 'RescoreJobApplicationsResponse' });

export type RescoreJobApplicationsResponse = z.infer<
  typeof rescoreJobApplicationsResponseSchema
>;

/** `RecruiterApplicationItem` of api-spec.md section 3.7 (APP-04 AC1). */
export const recruiterApplicationItemSchema = z
  .object({
    id: z.uuid(),
    candidate: z.object({
      id: z.uuid(),
      fullName: z.string(),
    }),
    status: applicationStatusSchema,
    aiStatus: aiStatusSchema,
    aiError: aiErrorSchema.nullable(),
    matchScore: z.number().int().min(0).max(100).nullable(),
    summary: z.string().nullable(),
    createdAt: z.iso.datetime(),
  })
  .meta({ id: 'RecruiterApplicationItem' });

export type RecruiterApplicationItemResponse = z.infer<
  typeof recruiterApplicationItemSchema
>;

export const recruiterApplicationListResponseSchema = z
  .object({
    data: z.array(recruiterApplicationItemSchema),
    meta: z.object({
      page: z.number().int().min(1),
      pageSize: z.number().int().min(1),
      total: z.number().int().min(0),
    }),
  })
  .meta({ id: 'RecruiterApplicationListResponse' });

export type RecruiterApplicationListResponse = z.infer<
  typeof recruiterApplicationListResponseSchema
>;

/** Query of `GET /jobs/:jobId/applications` (APP-04). */
export const jobApplicationsQuerySchema = z
  .strictObject({
    status: z.preprocess(
      (value) => (value === '' ? undefined : value),
      applicationStatusSchema.optional(),
    ),
    minScore: optionalQueryInt(0, 100),
    maxScore: optionalQueryInt(0, 100),
    page: optionalQueryInt(1, 10_000),
    pageSize: optionalQueryInt(1, 100),
  })
  .refine(
    (q) =>
      q.minScore === undefined ||
      q.maxScore === undefined ||
      q.minScore <= q.maxScore,
    {
      message: 'minScore phải nhỏ hơn hoặc bằng maxScore',
      path: ['minScore'],
    },
  )
  .meta({ id: 'JobApplicationsQuery' });

export type JobApplicationsQuery = z.infer<typeof jobApplicationsQuerySchema>;

export const recruiterTargetStatusSchema = z.enum([
  'SHORTLISTED',
  'HIRED',
  'REJECTED',
]);
export type RecruiterTargetStatus = z.infer<typeof recruiterTargetStatusSchema>;

/** Body of `PATCH /applications/:id/status` (APP-05, BR-05). */
export const changeApplicationStatusBodySchema = z
  .strictObject({
    status: recruiterTargetStatusSchema,
  })
  .meta({ id: 'ChangeApplicationStatusBody' });

export type ChangeApplicationStatusBody = z.infer<
  typeof changeApplicationStatusBodySchema
>;

/** Body of `POST /jobs/:jobId/applications/bulk-reject` (APP-06 AC1). */
export const bulkRejectBodySchema = z
  .strictObject({
    applicationIds: z
      .array(z.uuid())
      .min(1)
      .max(100)
      .refine(
        (ids) => new Set(ids.map((id) => id.toLowerCase())).size === ids.length,
        {
          message: 'Danh sách applicationIds không được trùng lặp',
        },
      ),
  })
  .meta({ id: 'BulkRejectBody' });

export type BulkRejectBody = z.infer<typeof bulkRejectBodySchema>;

export const bulkRejectSkippedReasonSchema = z.enum([
  'FINAL_STATUS',
  'NOT_IN_JOB',
]);

export const bulkRejectResponseSchema = z
  .object({
    rejected: z.array(z.uuid()),
    skipped: z.array(
      z.object({
        id: z.uuid(),
        reason: bulkRejectSkippedReasonSchema,
        status: applicationStatusSchema.nullable(),
      }),
    ),
  })
  .meta({ id: 'BulkRejectResponse' });

export type BulkRejectResponse = z.infer<typeof bulkRejectResponseSchema>;

/** BR-05 recruiter status transition matrix (api-spec.md section 3.7). */
export const ALLOWED_RECRUITER_TRANSITIONS: Record<
  ApplicationStatus,
  RecruiterTargetStatus[]
> = {
  SUBMITTED: ['REJECTED'],
  REVIEWING: ['SHORTLISTED', 'REJECTED'],
  SHORTLISTED: ['HIRED', 'REJECTED'],
  HIRED: [],
  REJECTED: [],
  WITHDRAWN: [],
};

export const recruiterApplicationMatchSchema = z.object({
  score: z.number().int().min(0).max(100),
  subScores: z.object({
    skills: z.number().int().min(0).max(100),
    experience: z.number().int().min(0).max(100),
    education: z.number().int().min(0).max(100),
    level: z.number().int().min(0).max(100),
  }),
  strengths: z.array(z.string()),
  gaps: z.array(z.string()),
  matchedSkills: z.array(z.string()),
  missingRequiredSkills: z.array(z.string()),
  missingNiceToHaveSkills: z.array(z.string()),
  summary: z.string(),
  isStale: z.boolean(),
});

export const recruiterApplicationHistoryItemSchema = z.object({
  fromStatus: applicationStatusSchema.nullable(),
  toStatus: applicationStatusSchema,
  changedBy: z.object({
    id: z.uuid(),
    fullName: z.string(),
    role: z.enum(['CANDIDATE', 'RECRUITER']),
  }),
  changedAt: z.iso.datetime(),
});

/** `RecruiterApplicationDetail` of api-spec.md section 3.7 (APP-05). */
export const recruiterApplicationDetailSchema = recruiterApplicationItemSchema
  .extend({
    job: z.object({
      id: z.uuid(),
      title: z.string(),
    }),
    coverLetter: z.string().nullable(),
    match: recruiterApplicationMatchSchema.nullable(),
    cv: z.object({
      id: z.uuid(),
      fileName: z.string(),
      downloadUrl: z.url(),
      downloadUrlExpiresAt: z.iso.datetime(),
      aiStatus: aiStatusSchema,
      parsed: parsedCvSchema.nullable(),
    }),
    history: z.array(recruiterApplicationHistoryItemSchema),
    allowedTransitions: z.array(recruiterTargetStatusSchema),
  })
  .meta({ id: 'RecruiterApplicationDetail' });

export type RecruiterApplicationDetailResponse = z.infer<
  typeof recruiterApplicationDetailSchema
>;

export interface RecruiterApplicationDetailRow
  extends RecruiterApplicationItemRow {
  coverLetter: string | null;
  job: MatchJobInput & { id: string };
  cv: {
    id: string;
    fileName: string;
    fileKey: string;
    aiStatus: AiStatus;
    parsed: unknown;
  };
  history: {
    fromStatus: ApplicationStatus | null;
    toStatus: ApplicationStatus;
    changedAt: Date;
    changedBy: {
      id: string;
      fullName: string;
      role: UserRole;
    };
  }[];
}

export function toRecruiterApplicationDetail(
  row: RecruiterApplicationDetailRow,
  downloadUrl: string,
  downloadUrlExpiresAt: string,
): RecruiterApplicationDetailResponse {
  const base = toRecruiterApplicationItem(row);

  let match: RecruiterApplicationDetailResponse['match'] = null;
  if (row.aiStatus === 'DONE' && row.matchScore !== null) {
    const parsedMatch = storedMatchResultSchema.safeParse(row.matchResult);
    if (parsedMatch.success) {
      const m = parsedMatch.data;
      match = {
        score: row.matchScore,
        subScores: m.subScores,
        strengths: m.strengths,
        gaps: m.gaps,
        matchedSkills: m.matchedSkills,
        missingRequiredSkills: m.missingRequiredSkills,
        missingNiceToHaveSkills: m.missingNiceToHaveSkills,
        summary: m.summary,
        isStale: m.jobContentHash !== computeJobContentHash(row.job),
      };
    }
  }

  const parsedCv =
    row.cv.aiStatus === 'DONE' && row.cv.parsed !== null
      ? parsedCvSchema.safeParse(row.cv.parsed)
      : null;

  return {
    ...base,
    job: {
      id: row.job.id,
      title: row.job.title,
    },
    coverLetter: row.coverLetter,
    match,
    cv: {
      id: row.cv.id,
      fileName: row.cv.fileName,
      downloadUrl,
      downloadUrlExpiresAt,
      aiStatus: row.cv.aiStatus,
      parsed: parsedCv?.success ? parsedCv.data : null,
    },
    history: row.history.map((h) => ({
      fromStatus: h.fromStatus,
      toStatus: h.toStatus,
      changedBy: {
        id: h.changedBy.id,
        fullName: h.changedBy.fullName,
        role: h.changedBy.role === 'CANDIDATE' ? 'CANDIDATE' : 'RECRUITER',
      },
      changedAt: h.changedAt.toISOString(),
    })),
    allowedTransitions: [...ALLOWED_RECRUITER_TRANSITIONS[row.status]],
  };
}

export interface RecruiterApplicationItemRow {
  id: string;
  status: ApplicationStatus;
  aiStatus: AiStatus;
  aiError: string | null;
  aiErrorCode: string | null;
  matchScore: number | null;
  matchResult: unknown;
  createdAt: Date;
  candidate: {
    id: string;
    fullName: string;
  };
}

export function toRecruiterApplicationItem(
  row: RecruiterApplicationItemRow,
): RecruiterApplicationItemResponse {
  const parsedErrorCode =
    row.aiStatus === 'FAILED' && row.aiError
      ? aiErrorCodeSchema.safeParse(row.aiErrorCode)
      : null;
  const aiError =
    parsedErrorCode?.success && row.aiError
      ? { code: parsedErrorCode.data, message: row.aiError }
      : null;

  const isDone = row.aiStatus === 'DONE';
  const summary =
    isDone &&
    row.matchResult &&
    typeof row.matchResult === 'object' &&
    typeof (row.matchResult as Record<string, unknown>).summary === 'string'
      ? ((row.matchResult as Record<string, unknown>).summary as string)
      : null;

  return {
    id: row.id,
    candidate: {
      id: row.candidate.id,
      fullName: row.candidate.fullName,
    },
    status: row.status,
    aiStatus: row.aiStatus,
    aiError,
    matchScore: isDone ? row.matchScore : null,
    summary,
    createdAt: row.createdAt.toISOString(),
  };
}

export interface CandidateApplicationRow {
  id: string;
  coverLetter: string | null;
  status: ApplicationStatus;
  matchScore: number | null;
  matchResult: unknown;
  aiStatus: AiStatus;
  createdAt: Date;
  updatedAt: Date;
  job: {
    id: string;
    title: string;
    company: { name: string };
  };
  cv: {
    id: string;
    fileName: string;
  };
}

function readStringArray(obj: Record<string, unknown>, key: string): string[] {
  const value = obj[key];
  if (!Array.isArray(value)) {
    return [];
  }
  return value.filter((item): item is string => typeof item === 'string');
}

function toCandidateFit(
  row: Pick<CandidateApplicationRow, 'status' | 'aiStatus' | 'matchScore' | 'matchResult'>,
): CandidateApplicationResponse['fit'] {
  if (
    row.status !== 'REJECTED' ||
    row.aiStatus !== 'DONE' ||
    row.matchScore === null
  ) {
    return null;
  }

  const level =
    row.matchScore >= 75 ? 'HIGH' : row.matchScore >= 50 ? 'MEDIUM' : 'LOW';
  const result =
    row.matchResult && typeof row.matchResult === 'object'
      ? (row.matchResult as Record<string, unknown>)
      : {};

  return {
    level,
    missingRequiredSkills: readStringArray(result, 'missingRequiredSkills'),
    missingNiceToHaveSkills: readStringArray(result, 'missingNiceToHaveSkills'),
  };
}

export function toCandidateApplicationResponse(
  row: CandidateApplicationRow,
): CandidateApplicationResponse {
  return {
    id: row.id,
    job: {
      id: row.job.id,
      title: row.job.title,
      companyName: row.job.company.name,
    },
    cv: {
      id: row.cv.id,
      fileName: row.cv.fileName,
    },
    coverLetter: row.coverLetter,
    status: row.status,
    fit: toCandidateFit(row),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}
