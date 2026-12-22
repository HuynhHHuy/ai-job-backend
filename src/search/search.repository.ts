import { Injectable } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client.js';
import type { JobLevelValue, WorkModeValue } from '../jobs/job.schemas.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { JobCardRow, SearchSort } from './search.schemas.js';

export interface JobFilterParams {
  todayVn: string;
  location?: string;
  workMode?: WorkModeValue;
  level?: JobLevelValue;
  salaryMin?: number;
  salaryMax?: number;
  page: number;
  pageSize: number;
}

export interface KeywordSearchParams extends JobFilterParams {
  q?: string;
  sort: SearchSort;
}

export interface SemanticSearchParams extends JobFilterParams {
  vector: number[];
  /** Vectors of another model are not comparable (erd.md section 3). */
  embeddingModel: string;
}

/** Escapes `%`, `_`, and `\` so user input is matched literally inside `ILIKE`. */
export function escapeLike(value: string): string {
  return value
    .replaceAll('\\', '\\\\')
    .replaceAll('%', '\\%')
    .replaceAll('_', '\\_');
}

/** Columns of `JobCardRow`. */
const CARD_COLUMNS = Prisma.sql`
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
`;

/** Jobs visible to candidates (erd.md section 3) that match the plain filters. */
function publicJobFilters(params: JobFilterParams): Prisma.Sql[] {
  const conditions: Prisma.Sql[] = [
    Prisma.sql`j.status = 'OPEN'::job_status`,
    Prisma.sql`j.deadline >= ${params.todayVn}::date`,
    Prisma.sql`j.deleted_at IS NULL`,
    Prisma.sql`j.hidden_at IS NULL`,
  ];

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

  return conditions;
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
    const conditions = publicJobFilters(params);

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
          ${CARD_COLUMNS}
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
  /**
   * Jobs by cosine similarity to `vector` within the filters (S6-06, AI-03 AC2).
   * No similarity threshold, so `total` counts every matching job that has a
   * vector (OQ-19).
   */
  async searchSemantic(
    params: SemanticSearchParams,
  ): Promise<{ rows: JobCardRow[]; total: number }> {
    const vector = `[${params.vector.join(',')}]`;
    const whereClause = Prisma.join(
      [
        ...publicJobFilters(params),
        Prisma.sql`j.embedding IS NOT NULL`,
        Prisma.sql`j.embedding_model = ${params.embeddingModel}`,
      ],
      ' AND ',
    );

    // A plain HNSW scan stops after `ef_search` (40) rows, before the filters
    // and OFFSET apply; the iterative scan continues until the page is full.
    // shortcut: it gives up after hnsw.max_scan_tuples (20,000) rows, raise that before there are as many open jobs.
    const [, countResult, rows] = await this.prisma.$transaction([
      this.prisma
        .$executeRaw`SELECT set_config('hnsw.iterative_scan', 'strict_order', true)`,
      this.prisma.$queryRaw<{ total: bigint }[]>`
        SELECT COUNT(*)::bigint AS total
        FROM "jobs" j
        WHERE ${whereClause}
      `,
      this.prisma.$queryRaw<JobCardRow[]>`
        SELECT
          ${CARD_COLUMNS}
        FROM "jobs" j
        INNER JOIN "companies" c ON c.id = j.company_id
        WHERE ${whereClause}
        ORDER BY j.embedding <=> ${vector}::vector, j.id
        LIMIT ${params.pageSize}
        OFFSET ${(params.page - 1) * params.pageSize}
      `,
    ]);

    return { rows, total: Number(countResult[0]?.total ?? 0n) };
  }
}
