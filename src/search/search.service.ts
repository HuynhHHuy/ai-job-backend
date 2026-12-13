import { HttpStatus, Injectable } from '@nestjs/common';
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

/**
 * Public job search (JOB-05, api-spec.md section 3.5).
 * Semantic search is added in S6-06 / S7-01; until then `mode=semantic` with
 * a non-empty query falls back to keyword with `fallback: true`.
 */
@Injectable()
export class SearchService {
  constructor(private readonly search: SearchRepository) {}

  async searchJobs(query: SearchJobsQuery): Promise<SearchJobsResponse> {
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

    // UC-06 A2: empty `q` always lists like keyword without fallback.
    // Non-empty `mode=semantic` falls back to keyword until S6-06 / S7-01.
    const fallback = requestedMode === 'semantic' && q !== undefined;

    const { rows, total } = await this.search.searchKeyword({
      todayVn: todayVn(),
      q,
      location,
      workMode: query.workMode,
      level: query.level,
      salaryMin: query.salaryMin,
      salaryMax: query.salaryMax,
      sort: fallback ? 'newest' : sort,
      page,
      pageSize,
    });

    return {
      data: rows.map(toJobCard),
      meta: {
        page,
        pageSize,
        total,
        mode: 'keyword',
        fallback,
      },
    };
  }
}
