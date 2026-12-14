import { Injectable } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client.js';
import type { JobLevelValue, WorkModeValue } from '../jobs/job.schemas.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { JobCardRow, SearchSort } from './search.schemas.js';

export interface KeywordSearchParams {
  todayVn: string;
  q?: string;
  location?: string;
  workMode?: WorkModeValue;
  level?: JobLevelValue;
  salaryMin?: number;
  salaryMax?: number;
  sort: SearchSort;
  page: number;
  pageSize: number;
}

/** Escapes `%`, `_`, and `\` so user input is matched literally inside `ILIKE`. */
export function escapeLike(value: string): string {
  return value
    .replaceAll('\\', '\\\\')
    .replaceAll('%', '\\%')
    .replaceAll('_', '\\_');
}

/**
 * Public job search queries (JOB-05, api-spec.md section 3.5, OQ-20).
 * Uses parameterized SQL so trigram GIN (`title`, `description`) and array
 * matching on `required_skills` / `nice_to_have_skills` run in one query.
 */
@Injectable()
export class SearchRepository {
  constructor(private readonly prisma: PrismaService) {}

  async searchKeyword(
    params: KeywordSearchParams,
  ): Promise<{ rows: JobCardRow[]; total: number }> {
    const conditions: Prisma.Sql[] = [
      Prisma.sql`j.status = 'OPEN'::job_status`,
      Prisma.sql`j.deadline >= ${params.todayVn}::date`,
      Prisma.sql`j.deleted_at IS NULL`,
      Prisma.sql`j.hidden_at IS NULL`,
    ];

    if (params.q) {
      const pattern = `%${escapeLike(params.q)}%`;
      // Skills match on a substring like title and description (JOB-05 AC3:
      // `q=node` finds `nodejs`), so the skill arrays are scanned, not indexed.
      // shortcut: unnest scan per row, fine at ~10k jobs (S7-03); past that, add a trigram index on the joined skills.
      conditions.push(Prisma.sql`(
        j.title ILIKE ${pattern} ESCAPE '\\'
        OR j.description ILIKE ${pattern} ESCAPE '\\'
        OR EXISTS (SELECT 1 FROM unnest(j.required_skills) AS s WHERE s ILIKE ${pattern} ESCAPE '\\')
        OR EXISTS (SELECT 1 FROM unnest(j.nice_to_have_skills) AS s WHERE s ILIKE ${pattern} ESCAPE '\\')
      )`);
    }

    if (params.location) {
      const locPattern = `%${escapeLike(params.location)}%`;
      conditions.push(Prisma.sql`j.location ILIKE ${locPattern} ESCAPE '\\'`);
    }

    if (params.workMode) {
      conditions.push(Prisma.sql`j.work_mode = ${params.workMode}::work_mode`);
    }

    if (params.level) {
      conditions.push(Prisma.sql`j.level = ${params.level}::job_level`);
    }

    // OQ-20: salary filter excludes jobs with no salary; matches intersecting ranges.
    if (params.salaryMin !== undefined || params.salaryMax !== undefined) {
      conditions.push(
        Prisma.sql`NOT (j.salary_min IS NULL AND j.salary_max IS NULL)`,
      );
      if (params.salaryMin !== undefined) {
        conditions.push(
          Prisma.sql`(j.salary_max IS NULL OR j.salary_max >= ${params.salaryMin})`,
        );
      }
      if (params.salaryMax !== undefined) {
        conditions.push(
          Prisma.sql`(j.salary_min IS NULL OR j.salary_min <= ${params.salaryMax})`,
        );
      }
    }

    const whereClause = Prisma.join(conditions, ' AND ');
    const orderBy =
      params.sort === 'salary'
        ? Prisma.sql`j.salary_max DESC NULLS LAST, j.published_at DESC NULLS LAST, j.id DESC`
        : Prisma.sql`j.published_at DESC NULLS LAST, j.id DESC`;

    const offset = (params.page - 1) * params.pageSize;

    const [countResult, rows] = await Promise.all([
      this.prisma.$queryRaw<{ total: bigint }[]>`
        SELECT COUNT(*)::bigint AS total
        FROM "jobs" j
        WHERE ${whereClause}
      `,
      this.prisma.$queryRaw<JobCardRow[]>`
        SELECT
          j.id,
          j.title,
          c.id AS "companyId",
          c.name AS "companyName",
          j.location,
          j.work_mode AS "workMode",
          j.level,
          j.salary_min AS "salaryMin",
          j.salary_max AS "salaryMax",
          j.currency,
          j.deadline,
          j.published_at AS "publishedAt",
          j.required_skills AS "requiredSkills"
        FROM "jobs" j
        INNER JOIN "companies" c ON c.id = j.company_id
        WHERE ${whereClause}
        ORDER BY ${orderBy}
        LIMIT ${params.pageSize}
        OFFSET ${offset}
      `,
    ]);

    return {
      rows,
      total: Number(countResult[0]?.total ?? 0n),
    };
  }
}
