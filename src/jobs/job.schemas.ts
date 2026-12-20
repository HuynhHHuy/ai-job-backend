import { z } from 'zod';
import { formatDateOnly, todayVn } from '../common/date-vn.js';
import {
  companySizeSchema,
  type CompanySizeValue,
} from '../companies/company.schemas.js';

export const workModeSchema = z.enum(['ONSITE', 'HYBRID', 'REMOTE']);
export type WorkModeValue = z.infer<typeof workModeSchema>;

export const jobLevelSchema = z.enum([
  'INTERN',
  'FRESHER',
  'JUNIOR',
  'MIDDLE',
  'SENIOR',
  'LEAD',
]);
export type JobLevelValue = z.infer<typeof jobLevelSchema>;

export const jobStatusSchema = z.enum(['DRAFT', 'OPEN', 'CLOSED']);
export type JobStatusValue = z.infer<typeof jobStatusSchema>;

/** MVP accepts only VND (api-spec.md section 3.4, OQ-20). */
export const currencySchema = z.literal('VND');

export const jobIdParamSchema = z.uuid();

/** PostgreSQL INT4 upper bound, shared by job body and search query schemas. */
export const MAX_INT32 = 2_147_483_647;

const titleSchema = z.string().trim().min(5).max(150);
const descriptionSchema = z.string().trim().min(1).max(10_000);
const requirementsSchema = z.string().trim().min(1).max(10_000);
const skillItemSchema = z.string().trim().min(1).max(50);
const requiredSkillsSchema = z.array(skillItemSchema).min(1).max(15);
const niceToHaveSkillsSchema = z.array(skillItemSchema).max(15);
const locationSchema = z.string().trim().min(2).max(100);
const salaryBoundSchema = z.number().int().min(0).max(MAX_INT32);
const deadlineSchema = z.iso.date();

/** Request body of `POST /jobs` (JOB-02, api-spec.md section 3.4). */
export const createJobSchema = z
  .strictObject({
    title: titleSchema,
    description: descriptionSchema,
    requirements: requirementsSchema,
    requiredSkills: requiredSkillsSchema,
    niceToHaveSkills: niceToHaveSkillsSchema.optional(),
    location: locationSchema,
    workMode: workModeSchema,
    level: jobLevelSchema,
    salaryMin: salaryBoundSchema.nullable().optional(),
    salaryMax: salaryBoundSchema.nullable().optional(),
    currency: currencySchema.optional(),
    deadline: deadlineSchema,
  })
  .meta({ id: 'CreateJobBody' });

export type CreateJobBody = z.infer<typeof createJobSchema>;

/** Request body of `PATCH /jobs/:id` (JOB-03, api-spec.md section 3.4). */
export const updateJobSchema = z
  .strictObject({
    title: titleSchema.optional(),
    description: descriptionSchema.optional(),
    requirements: requirementsSchema.optional(),
    requiredSkills: requiredSkillsSchema.optional(),
    niceToHaveSkills: niceToHaveSkillsSchema.optional(),
    location: locationSchema.optional(),
    workMode: workModeSchema.optional(),
    level: jobLevelSchema.optional(),
    salaryMin: salaryBoundSchema.nullable().optional(),
    salaryMax: salaryBoundSchema.nullable().optional(),
    currency: currencySchema.optional(),
    deadline: deadlineSchema.optional(),
  })
  .meta({ id: 'UpdateJobBody' });

export type UpdateJobBody = z.infer<typeof updateJobSchema>;

/** `RecruiterJob` of api-spec.md section 3.4. */
export const recruiterJobSchema = z
  .object({
    id: z.uuid(),
    title: z.string(),
    description: z.string(),
    requirements: z.string(),
    requiredSkills: z.array(z.string()),
    niceToHaveSkills: z.array(z.string()),
    location: z.string(),
    workMode: workModeSchema,
    level: jobLevelSchema,
    salaryMin: z.number().int().nullable(),
    salaryMax: z.number().int().nullable(),
    currency: currencySchema,
    deadline: z.iso.date(),
    status: jobStatusSchema,
    isExpired: z.boolean(),
    hiddenAt: z.iso.datetime().nullable(),
    hiddenReason: z.string().nullable(),
    publishedAt: z.iso.datetime().nullable(),
    applicationCount: z.number().int(),
    newApplicationCount: z.number().int(),
    createdAt: z.iso.datetime(),
    updatedAt: z.iso.datetime(),
  })
  .meta({ id: 'RecruiterJob' });

export type RecruiterJobResponse = z.infer<typeof recruiterJobSchema>;

/** `GET /me/jobs/:id` and `PATCH /jobs/:id` response (JOB-03 AC6). */
export const recruiterJobDetailSchema = recruiterJobSchema
  .extend({
    scoredApplicationCount: z.number().int(),
  })
  .meta({ id: 'RecruiterJobDetail' });

export type RecruiterJobDetailResponse = z.infer<
  typeof recruiterJobDetailSchema
>;

const optionalQueryInt = (min: number, max: number) =>
  z.preprocess(
    (value) => (value === '' ? undefined : value),
    z.coerce.number().int().min(min).max(max).optional(),
  );

/** Query parameters of `GET /me/jobs` (JOB-04, api-spec.md section 3.4). */
export const myJobsQuerySchema = z
  .strictObject({
    page: optionalQueryInt(1, 10_000),
    pageSize: optionalQueryInt(1, 100),
    status: z.preprocess(
      (value) => (value === '' ? undefined : value),
      jobStatusSchema.optional(),
    ),
  })
  .meta({ id: 'MyJobsQuery' });

export type MyJobsQuery = z.infer<typeof myJobsQuerySchema>;

export const recruiterJobListResponseSchema = z
  .object({
    data: z.array(recruiterJobSchema),
    meta: z.object({
      page: z.number().int().min(1),
      pageSize: z.number().int().min(1),
      total: z.number().int().min(0),
    }),
  })
  .meta({ id: 'RecruiterJobListResponse' });

export type RecruiterJobListResponse = z.infer<
  typeof recruiterJobListResponseSchema
>;

/** The columns `toRecruiterJobResponse` reads. */
export interface JobRow {
  id: string;
  companyId: string;
  title: string;
  description: string;
  requirements: string;
  requiredSkills: string[];
  niceToHaveSkills: string[];
  location: string;
  workMode: WorkModeValue;
  level: JobLevelValue;
  salaryMin: number | null;
  salaryMax: number | null;
  currency: string;
  deadline: Date;
  status: JobStatusValue;
  publishedAt: Date | null;
  hiddenAt: Date | null;
  hiddenReason: string | null;
  deletedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface JobCounts {
  applicationCount: number;
  newApplicationCount: number;
  scoredApplicationCount?: number;
}

const ZERO_COUNTS: JobCounts = {
  applicationCount: 0,
  newApplicationCount: 0,
  scoredApplicationCount: 0,
};

export function toRecruiterJobResponse(
  job: JobRow,
  counts: JobCounts = ZERO_COUNTS,
  today: string = todayVn(),
): RecruiterJobResponse {
  const deadline = formatDateOnly(job.deadline);
  return {
    id: job.id,
    title: job.title,
    description: job.description,
    requirements: job.requirements,
    requiredSkills: job.requiredSkills,
    niceToHaveSkills: job.niceToHaveSkills,
    location: job.location,
    workMode: job.workMode,
    level: job.level,
    salaryMin: job.salaryMin,
    salaryMax: job.salaryMax,
    currency: job.currency.trim() as 'VND',
    deadline,
    status: job.status,
    // JOB-04 AC2: OPEN job past deadline in Vietnam time.
    isExpired: job.status === 'OPEN' && deadline < today,
    hiddenAt: job.hiddenAt ? job.hiddenAt.toISOString() : null,
    hiddenReason: job.hiddenReason,
    publishedAt: job.publishedAt ? job.publishedAt.toISOString() : null,
    applicationCount: counts.applicationCount,
    newApplicationCount: counts.newApplicationCount,
    createdAt: job.createdAt.toISOString(),
    updatedAt: job.updatedAt.toISOString(),
  };
}

export function toRecruiterJobDetailResponse(
  job: JobRow,
  counts: JobCounts = ZERO_COUNTS,
  today: string = todayVn(),
): RecruiterJobDetailResponse {
  return {
    ...toRecruiterJobResponse(job, counts, today),
    scoredApplicationCount: counts.scoredApplicationCount ?? 0,
  };
}

export const publicJobCompanySchema = z
  .object({
    id: z.uuid(),
    name: z.string(),
    description: z.string().nullable(),
    website: z.string().nullable(),
    address: z.string().nullable(),
    size: companySizeSchema.nullable(),
  })
  .meta({ id: 'PublicJobCompany' });

/** `PublicJobDetail` of api-spec.md section 3.4 (JOB-06). */
export const publicJobDetailSchema = z
  .object({
    id: z.uuid(),
    title: z.string(),
    description: z.string(),
    requirements: z.string(),
    requiredSkills: z.array(z.string()),
    niceToHaveSkills: z.array(z.string()),
    location: z.string(),
    workMode: workModeSchema,
    level: jobLevelSchema,
    salaryMin: z.number().int().nullable(),
    salaryMax: z.number().int().nullable(),
    currency: currencySchema,
    deadline: z.iso.date(),
    status: z.enum(['OPEN', 'CLOSED']),
    publishedAt: z.iso.datetime(),
    isAcceptingApplications: z.boolean(),
    company: publicJobCompanySchema,
    viewerHasApplied: z.boolean().nullable(),
  })
  .meta({ id: 'PublicJobDetail' });

export type PublicJobDetailResponse = z.infer<typeof publicJobDetailSchema>;

export interface PublicJobRow {
  id: string;
  title: string;
  description: string;
  requirements: string;
  requiredSkills: string[];
  niceToHaveSkills: string[];
  location: string;
  workMode: WorkModeValue;
  level: JobLevelValue;
  salaryMin: number | null;
  salaryMax: number | null;
  currency: string;
  deadline: Date;
  status: JobStatusValue;
  publishedAt: Date | null;
  company: {
    id: string;
    name: string;
    description: string | null;
    website: string | null;
    address: string | null;
    size: CompanySizeValue | null;
  };
}

export function toPublicJobDetailResponse(
  job: PublicJobRow,
  viewerHasApplied: boolean | null,
  today: string = todayVn(),
): PublicJobDetailResponse {
  const deadline = formatDateOnly(job.deadline);
  const status = job.status === 'OPEN' ? 'OPEN' : 'CLOSED';
  return {
    id: job.id,
    title: job.title,
    description: job.description,
    requirements: job.requirements,
    requiredSkills: job.requiredSkills,
    niceToHaveSkills: job.niceToHaveSkills,
    location: job.location,
    workMode: job.workMode,
    level: job.level,
    salaryMin: job.salaryMin,
    salaryMax: job.salaryMax,
    currency: job.currency.trim() as 'VND',
    deadline,
    status,
    publishedAt: (job.publishedAt ?? new Date(0)).toISOString(),
    // JOB-03 AC2, AC4: accepting applications only when OPEN and not past deadline in VN time.
    isAcceptingApplications: status === 'OPEN' && deadline >= today,
    company: {
      id: job.company.id,
      name: job.company.name,
      description: job.company.description,
      website: job.company.website,
      address: job.company.address,
      size: job.company.size,
    },
    viewerHasApplied,
  };
}
