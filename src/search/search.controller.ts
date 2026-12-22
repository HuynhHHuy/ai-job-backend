import { Controller, Get, Query } from '@nestjs/common';
import {
  ApiOkResponse,
  ApiQuery,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import {
  OptionalUser,
  type AuthUser,
} from '../auth/decorators/current-user.decorator.js';
import { OptionalAuth } from '../auth/decorators/optional-auth.decorator.js';
import {
  jobLevelSchema,
  MAX_INT32,
  workModeSchema,
} from '../jobs/job.schemas.js';
import {
  searchJobsQuerySchema,
  searchJobsResponseSchema,
  searchModeSchema,
  searchSortSchema,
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
  // @nestjs/swagger 12 does not expand `@Query({ schema })` into OpenAPI query parameters.
  @ApiQuery({ name: 'mode', required: false, enum: searchModeSchema.options })
  @ApiQuery({ name: 'q', required: false, type: 'string', maxLength: 300 })
  @ApiQuery({
    name: 'location',
    required: false,
    type: 'string',
    maxLength: 100,
  })
  @ApiQuery({ name: 'workMode', required: false, enum: workModeSchema.options })
  @ApiQuery({ name: 'level', required: false, enum: jobLevelSchema.options })
  @ApiQuery({
    name: 'salaryMin',
    required: false,
    type: 'integer',
    minimum: 0,
    maximum: MAX_INT32,
  })
  @ApiQuery({
    name: 'salaryMax',
    required: false,
    type: 'integer',
    minimum: 0,
    maximum: MAX_INT32,
  })
  @ApiQuery({ name: 'sort', required: false, enum: searchSortSchema.options })
  @ApiQuery({
    name: 'page',
    required: false,
    type: 'integer',
    minimum: 1,
    maximum: 10_000,
  })
  @ApiQuery({
    name: 'pageSize',
    required: false,
    type: 'integer',
    minimum: 1,
    maximum: 100,
  })
  @ApiOkResponse({ standardSchema: searchJobsResponseSchema })
  @ApiUnauthorizedResponse({ description: 'UNAUTHENTICATED' })
  searchJobs(
    @Query({ schema: searchJobsQuerySchema }) query: SearchJobsQuery,
    @OptionalUser() user: AuthUser | undefined,
  ): Promise<SearchJobsResponse> {
    return this.search.searchJobs(query, user?.id);
  }
}
