import {
  Body,
  Controller,
  Delete,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiTags,
  ApiUnauthorizedResponse,
  ApiUnprocessableEntityResponse,
} from '@nestjs/swagger';
import {
  CurrentUser,
  type AuthUser,
} from '../auth/decorators/current-user.decorator.js';
import { Roles } from '../auth/decorators/roles.decorator.js';
import {
  createJobSchema,
  jobIdParamSchema,
  recruiterJobDetailSchema,
  recruiterJobSchema,
  updateJobSchema,
  type CreateJobBody,
  type RecruiterJobDetailResponse,
  type RecruiterJobResponse,
  type UpdateJobBody,
} from './job.schemas.js';
import { JobsService } from './jobs.service.js';

/** Recruiter job mutations (JOB-02, JOB-03, api-spec.md section 3.4). */
@ApiTags('jobs')
@ApiBearerAuth()
@Roles('RECRUITER')
@Controller('jobs')
export class JobsController {
  constructor(private readonly jobs: JobsService) {}

  @Post()
  @ApiCreatedResponse({ standardSchema: recruiterJobSchema })
  @ApiUnauthorizedResponse({ description: 'UNAUTHENTICATED' })
  @ApiForbiddenResponse({ description: 'FORBIDDEN' })
  @ApiUnprocessableEntityResponse({ description: 'COMPANY_REQUIRED' })
  createJob(
    @CurrentUser() user: AuthUser,
    @Body({ schema: createJobSchema }) body: CreateJobBody,
  ): Promise<RecruiterJobResponse> {
    return this.jobs.createJob(user.id, body);
  }

  @Patch(':id')
  @ApiOkResponse({ standardSchema: recruiterJobDetailSchema })
  @ApiUnauthorizedResponse({ description: 'UNAUTHENTICATED' })
  @ApiForbiddenResponse({ description: 'FORBIDDEN' })
  @ApiNotFoundResponse({ description: 'JOB_NOT_FOUND' })
  updateJob(
    @CurrentUser() user: AuthUser,
    @Param('id', { schema: jobIdParamSchema }) id: string,
    @Body({ schema: updateJobSchema }) body: UpdateJobBody,
  ): Promise<RecruiterJobDetailResponse> {
    return this.jobs.updateJob(user.id, id, body);
  }

  @Post(':id/publish')
  @HttpCode(HttpStatus.OK)
  @ApiOkResponse({ standardSchema: recruiterJobSchema })
  @ApiUnauthorizedResponse({ description: 'UNAUTHENTICATED' })
  @ApiForbiddenResponse({ description: 'FORBIDDEN' })
  @ApiNotFoundResponse({ description: 'JOB_NOT_FOUND' })
  @ApiUnprocessableEntityResponse({
    description: 'INVALID_STATUS_TRANSITION, JOB_DEADLINE_PASSED',
  })
  publishJob(
    @CurrentUser() user: AuthUser,
    @Param('id', { schema: jobIdParamSchema }) id: string,
  ): Promise<RecruiterJobResponse> {
    return this.jobs.publishJob(user.id, id);
  }

  @Post(':id/close')
  @HttpCode(HttpStatus.OK)
  @ApiOkResponse({ standardSchema: recruiterJobSchema })
  @ApiUnauthorizedResponse({ description: 'UNAUTHENTICATED' })
  @ApiForbiddenResponse({ description: 'FORBIDDEN' })
  @ApiNotFoundResponse({ description: 'JOB_NOT_FOUND' })
  @ApiUnprocessableEntityResponse({ description: 'INVALID_STATUS_TRANSITION' })
  closeJob(
    @CurrentUser() user: AuthUser,
    @Param('id', { schema: jobIdParamSchema }) id: string,
  ): Promise<RecruiterJobResponse> {
    return this.jobs.closeJob(user.id, id);
  }

  @Post(':id/reopen')
  @HttpCode(HttpStatus.OK)
  @ApiOkResponse({ standardSchema: recruiterJobSchema })
  @ApiUnauthorizedResponse({ description: 'UNAUTHENTICATED' })
  @ApiForbiddenResponse({ description: 'FORBIDDEN' })
  @ApiNotFoundResponse({ description: 'JOB_NOT_FOUND' })
  @ApiUnprocessableEntityResponse({
    description: 'INVALID_STATUS_TRANSITION, JOB_DEADLINE_PASSED',
  })
  reopenJob(
    @CurrentUser() user: AuthUser,
    @Param('id', { schema: jobIdParamSchema }) id: string,
  ): Promise<RecruiterJobResponse> {
    return this.jobs.reopenJob(user.id, id);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiNoContentResponse()
  @ApiUnauthorizedResponse({ description: 'UNAUTHENTICATED' })
  @ApiForbiddenResponse({ description: 'FORBIDDEN' })
  @ApiNotFoundResponse({ description: 'JOB_NOT_FOUND' })
  @ApiUnprocessableEntityResponse({ description: 'JOB_HAS_APPLICATIONS' })
  deleteJob(
    @CurrentUser() user: AuthUser,
    @Param('id', { schema: jobIdParamSchema }) id: string,
  ): Promise<void> {
    return this.jobs.deleteJob(user.id, id);
  }
}
