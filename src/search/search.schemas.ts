import { z } from 'zod';
import { formatDateOnly } from '../common/date-vn.js';
import {
  currencySchema,
  jobLevelSchema,
  MAX_INT32,
  workModeSchema,
  type JobLevelValue,
  type WorkModeValue,
} from '../jobs/job.schemas.js';

export const searchModeSchema = z.enum(['keyword', 'semantic']);
export type SearchMode = z.infer<typeof searchModeSchema>;

export const searchSortSchema = z.enum(['newest', 'salary']);
export type SearchSort = z.infer<typeof searchSortSchema>;

/** Treats empty query strings (`?salaryMin=`) as absent instead of coercing to 0. */
const optionalQueryInt = (min: number, max: number) =>
  z.preprocess(
    (value) => (value === '' ? undefined : value),
    z.coerce.number().int().min(min).max(max).optional(),
  );

/** Query parameters of `GET /search/jobs` (JOB-05, api-spec.md section 3.5). */
export const searchJobsQuerySchema = z
  .strictObject({
    mode: searchModeSchema.optional(),
    q: z.string().trim().max(300).optional(),
    location: z.string().trim().max(100).optional(),
    workMode: workModeSchema.optional(),
    level: jobLevelSchema.optional(),
    salaryMin: optionalQueryInt(0, MAX_INT32),
    salaryMax: optionalQueryInt(0, MAX_INT32),
    sort: searchSortSchema.optional(),
    page: optionalQueryInt(1, 10_000),
    pageSize: optionalQueryInt(1, 100),
  })
  .meta({ id: 'SearchJobsQuery' });

export type SearchJobsQuery = z.infer<typeof searchJobsQuerySchema>;

/** `JobCard` of api-spec.md section 3.5. */
export const jobCardSchema = z
  .object({
    id: z.uuid(),
    title: z.string(),
    company: z.object({
      id: z.uuid(),
      name: z.string(),
    }),
    location: z.string(),
    workMode: workModeSchema,
    level: jobLevelSchema,
    salaryMin: z.number().int().nullable(),
    salaryMax: z.number().int().nullable(),
    currency: currencySchema,
    deadline: z.iso.date(),
    publishedAt: z.iso.datetime(),
    requiredSkills: z.array(z.string()),
  })
  .meta({ id: 'JobCard' });

export type JobCard = z.infer<typeof jobCardSchema>;

export const searchJobsResponseSchema = z
  .object({
    data: z.array(jobCardSchema),
    meta: z.object({
      page: z.number().int(),
      pageSize: z.number().int(),
      total: z.number().int(),
      mode: searchModeSchema,
      fallback: z.boolean(),
    }),
  })
  .meta({ id: 'SearchJobsResponse' });

export type SearchJobsResponse = z.infer<typeof searchJobsResponseSchema>;

export interface JobCardRow {
  id: string;
  title: string;
  companyId: string;
  companyName: string;
  location: string;
  workMode: WorkModeValue;
  level: JobLevelValue;
  salaryMin: number | null;
  salaryMax: number | null;
  currency: string;
  deadline: Date;
  publishedAt: Date | null;
  requiredSkills: string[];
}

export function toJobCard(row: JobCardRow): JobCard {
  return {
    id: row.id,
    title: row.title,
    company: {
      id: row.companyId,
      name: row.companyName,
    },
    location: row.location,
    workMode: row.workMode,
    level: row.level,
    salaryMin: row.salaryMin,
    salaryMax: row.salaryMax,
    currency: row.currency.trim() as 'VND',
    deadline: formatDateOnly(row.deadline),
    publishedAt: (row.publishedAt ?? new Date(0)).toISOString(),
    requiredSkills: row.requiredSkills,
  };
}
