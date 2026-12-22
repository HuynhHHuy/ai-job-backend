import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import { AiService } from '../ai/ai.service.js';
import { todayVn } from '../common/date-vn.js';
import { AppError, type ErrorDetail } from '../common/errors/app-error.js';
import { SearchRepository } from './search.repository.js';
import {
  toJobCard,
  type SearchJobsQuery,
  type SearchJobsResponse,
} from './search.schemas.js';

const DEFAULT_PAGE = 1;
const DEFAULT_PAGE_SIZE = 20;
/** AI-03 AC4. */
const QUERY_EMBED_TIMEOUT_MS = 3_000;

/**
 * Public job search by keyword (JOB-05) or meaning (AI-03), api-spec.md
 * section 3.5.
 */
@Injectable()
export class SearchService {
  private readonly logger = new Logger(SearchService.name);

  constructor(
    private readonly search: SearchRepository,
    private readonly ai: AiService,
  ) {}

  async searchJobs(
    query: SearchJobsQuery,
    userId?: string,
  ): Promise<SearchJobsResponse> {
    const requestedMode = query.mode ?? 'keyword';
    const q = query.q && query.q.length > 0 ? query.q : undefined;
    const location =
      query.location && query.location.length > 0 ? query.location : undefined;
    const page = query.page ?? DEFAULT_PAGE;
    const pageSize = query.pageSize ?? DEFAULT_PAGE_SIZE;
    const sort = query.sort ?? 'newest';

    const details: ErrorDetail[] = [];
    if (
      query.salaryMin !== undefined &&
      query.salaryMax !== undefined &&
      query.salaryMin > query.salaryMax
    ) {
      details.push({
        field: 'salaryMax',
        message: 'Lương tối đa phải lớn hơn hoặc bằng lương tối thiểu',
      });
    }
    if (requestedMode === 'semantic' && q !== undefined && q.length < 3) {
      details.push({
        field: 'q',
        message: 'Mô tả tìm kiếm ngữ nghĩa cần ít nhất 3 ký tự',
      });
    }
    if (details.length > 0) {
      throw new AppError(
        HttpStatus.BAD_REQUEST,
        'VALIDATION_ERROR',
        'Dữ liệu không hợp lệ',
        { details },
      );
    }

    const filters = {
      todayVn: todayVn(),
      location,
      workMode: query.workMode,
      level: query.level,
      salaryMin: query.salaryMin,
      salaryMax: query.salaryMax,
      page,
      pageSize,
    };

    // UC-06 A2: empty `q` always lists like keyword without fallback.
    const wantsSemantic = requestedMode === 'semantic' && q !== undefined;
    const vector = wantsSemantic ? await this.embedQuery(q, userId) : null;

    const { rows, total } = vector
      ? await this.search.searchSemantic({
          ...filters,
          vector,
          embeddingModel: this.ai.embeddingModel,
        })
      : await this.search.searchKeyword({
          ...filters,
          q,
          sort: wantsSemantic ? 'newest' : sort,
        });

    return {
      data: rows.map(toJobCard),
      meta: {
        page,
        pageSize,
        total,
        mode: vector ? 'semantic' : 'keyword',
        fallback: wantsSemantic && !vector,
      },
    };
  }

  /** The query's vector, or null to fall back to keyword (AI-03 AC4). */
  private async embedQuery(
    q: string,
    userId: string | undefined,
  ): Promise<number[] | null> {
    // Guests stay on keyword until S7-01 adds their 20/hour limit: without it
    // anyone could spend the daily AI quota.
    if (!userId) {
      return null;
    }
    try {
      const { vector } = await this.ai.embed({
        text: q,
        userId,
        timeoutMs: QUERY_EMBED_TIMEOUT_MS,
      });
      return vector;
    } catch (error) {
      this.logger.warn(
        { err: error },
        'Query embedding failed; falling back to keyword search',
      );
      return null;
    }
  }
}
