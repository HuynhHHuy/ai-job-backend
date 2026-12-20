import { Controller, Get, Param, Query } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiQuery,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import {
  CurrentUser,
  type AuthUser,
} from '../auth/decorators/current-user.decorator.js';
import { Roles } from '../auth/decorators/roles.decorator.js';
import {
  jobIdParamSchema,
  jobStatusSchema,
  myJobsQuerySchema,
  recruiterJobDetailSchema,
  recruiterJobListResponseSchema,
  type MyJobsQuery,
  type RecruiterJobDetailResponse,
  type RecruiterJobListResponse,
} from './job.schemas.js';
import { JobsService } from './jobs.service.js';

/** Recruiter's own jobs read endpoints (JOB-04, api-spec.md section 3.4). */
@ApiTags('jobs')
@ApiBearerAuth()
@Roles('RECRUITER')
@Controller('me/jobs')
export class MyJobsController {
  constructor(private readonly jobs: JobsService) {}

  @Get()
  @ApiQuery({
    name: 'page',
    required: false,
    schema: { type: 'integer', minimum: 1, maximum: 10000 },
  })
  @ApiQuery({
    name: 'pageSize',
    required: false,
    schema: { type: 'integer', minimum: 1, maximum: 100 },
  })
  @ApiQuery({
    name: 'status',
    required: false,
    enum: jobStatusSchema.options,
  })
  @ApiOkResponse({ standardSchema: recruiterJobListResponseSchema })
  @ApiUnauthorizedResponse({ description: 'UNAUTHENTICATED' })
  @ApiForbiddenResponse({ description: 'FORBIDDEN' })
  listMyJobs(
    @CurrentUser() user: AuthUser,
    @Query({ schema: myJobsQuerySchema }) query: MyJobsQuery,
  ): Promise<RecruiterJobListResponse> {
    return this.jobs.listMyJobs(user.id, query);
  }

  @Get(':id')
  @ApiOkResponse({ standardSchema: recruiterJobDetailSchema })
  @ApiUnauthorizedResponse({ description: 'UNAUTHENTICATED' })
  @ApiForbiddenResponse({ description: 'FORBIDDEN' })
  @ApiNotFoundResponse({ description: 'JOB_NOT_FOUND' })
  getMyJob(
    @CurrentUser() user: AuthUser,
    @Param('id', { schema: jobIdParamSchema }) id: string,
  ): Promise<RecruiterJobDetailResponse> {
    return this.jobs.getMyJob(user.id, id);
  }
}
