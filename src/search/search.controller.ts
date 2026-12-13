import { Controller, Get, Query } from '@nestjs/common';
import {
  ApiOkResponse,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { OptionalAuth } from '../auth/decorators/optional-auth.decorator.js';
import {
  searchJobsQuerySchema,
  searchJobsResponseSchema,
  type SearchJobsQuery,
  type SearchJobsResponse,
} from './search.schemas.js';
import { SearchService } from './search.service.js';

/** Public job search endpoints (JOB-05, AI-03, api-spec.md section 3.5). */
@ApiTags('search')
@Controller('search')
export class SearchController {
  constructor(private readonly search: SearchService) {}

  @Get('jobs')
  @OptionalAuth()
  @ApiOkResponse({ standardSchema: searchJobsResponseSchema })
  @ApiUnauthorizedResponse({ description: 'UNAUTHENTICATED' })
  searchJobs(
    @Query({ schema: searchJobsQuerySchema }) query: SearchJobsQuery,
  ): Promise<SearchJobsResponse> {
    return this.search.searchJobs(query);
  }
}
