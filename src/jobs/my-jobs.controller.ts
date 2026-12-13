import { Controller, Get, Param } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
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
  recruiterJobDetailSchema,
  type RecruiterJobDetailResponse,
} from './job.schemas.js';
import { JobsService } from './jobs.service.js';

/** Recruiter's own jobs read endpoints (api-spec.md section 3.4). */
@ApiTags('jobs')
@ApiBearerAuth()
@Roles('RECRUITER')
@Controller('me/jobs')
export class MyJobsController {
  constructor(private readonly jobs: JobsService) {}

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
