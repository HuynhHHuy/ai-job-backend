import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
} from '@nestjs/common';
import {
  ApiAcceptedResponse,
  ApiBearerAuth,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiQuery,
  ApiTags,
  ApiTooManyRequestsResponse,
  ApiUnauthorizedResponse,
  ApiUnprocessableEntityResponse,
} from '@nestjs/swagger';
import { z } from 'zod';
import {
  CurrentUser,
  type AuthUser,
} from '../auth/decorators/current-user.decorator.js';
import { Roles } from '../auth/decorators/roles.decorator.js';
import {
  applicationStatusSchema,
  candidateApplicationListResponseSchema,
  candidateApplicationSchema,
  jobApplicationsQuerySchema,
  myApplicationsQuerySchema,
  recruiterApplicationListResponseSchema,
  rescoreApplicationResponseSchema,
  rescoreJobApplicationsResponseSchema,
  submitApplicationBodySchema,
  type CandidateApplicationListResponse,
  type CandidateApplicationResponse,
  type JobApplicationsQuery,
  type MyApplicationsQuery,
  type RecruiterApplicationListResponse,
  type RescoreApplicationResponse,
  type RescoreJobApplicationsResponse,
  type SubmitApplicationBody,
} from './application.schemas.js';
import { ApplicationsService } from './applications.service.js';

const uuidParamSchema = z.uuid();

@ApiTags('applications')
@ApiBearerAuth()
@Controller()
export class ApplicationsController {
  constructor(private readonly applications: ApplicationsService) {}

  @Post('jobs/:jobId/applications')
  @Roles('CANDIDATE')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Nộp đơn ứng tuyển (APP-01)' })
  @ApiCreatedResponse({ standardSchema: candidateApplicationSchema })
  @ApiUnauthorizedResponse({ description: 'UNAUTHENTICATED' })
  @ApiForbiddenResponse({ description: 'FORBIDDEN' })
  @ApiNotFoundResponse({ description: 'JOB_NOT_FOUND / CV_NOT_FOUND' })
  @ApiConflictResponse({ description: 'ALREADY_APPLIED' })
  @ApiUnprocessableEntityResponse({ description: 'JOB_NOT_OPEN' })
  submitApplication(
    @CurrentUser() user: AuthUser,
    @Param('jobId', { schema: uuidParamSchema }) jobId: string,
    @Body({ schema: submitApplicationBodySchema }) body: SubmitApplicationBody,
  ): Promise<CandidateApplicationResponse> {
    return this.applications.submitApplication(user.id, jobId, body);
  }

  @Get('me/applications')
  @Roles('CANDIDATE')
  @ApiOperation({ summary: 'Danh sách đơn đã nộp của tôi (APP-02)' })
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
    enum: applicationStatusSchema.options,
  })
  @ApiOkResponse({ standardSchema: candidateApplicationListResponseSchema })
  @ApiUnauthorizedResponse({ description: 'UNAUTHENTICATED' })
  @ApiForbiddenResponse({ description: 'FORBIDDEN' })
  listMyApplications(
    @CurrentUser() user: AuthUser,
    @Query({ schema: myApplicationsQuerySchema }) query: MyApplicationsQuery,
  ): Promise<CandidateApplicationListResponse> {
    return this.applications.listMyApplications(user.id, query);
  }

  @Post('applications/:id/withdraw')
  @Roles('CANDIDATE')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Rút đơn ứng tuyển (APP-03)' })
  @ApiOkResponse({ standardSchema: candidateApplicationSchema })
  @ApiUnauthorizedResponse({ description: 'UNAUTHENTICATED' })
  @ApiForbiddenResponse({ description: 'FORBIDDEN' })
  @ApiNotFoundResponse({ description: 'APPLICATION_NOT_FOUND' })
  @ApiUnprocessableEntityResponse({ description: 'INVALID_STATUS_TRANSITION' })
  withdrawApplication(
    @CurrentUser() user: AuthUser,
    @Param('id', { schema: uuidParamSchema }) id: string,
  ): Promise<CandidateApplicationResponse> {
    return this.applications.withdrawApplication(user.id, id);
  }

  @Get('jobs/:jobId/applications')
  @Roles('RECRUITER')
  @ApiOperation({ summary: 'Danh sách ứng viên của một tin tuyển dụng (APP-04)' })
  @ApiQuery({
    name: 'status',
    required: false,
    enum: applicationStatusSchema.options,
  })
  @ApiQuery({
    name: 'minScore',
    required: false,
    schema: { type: 'integer', minimum: 0, maximum: 100 },
  })
  @ApiQuery({
    name: 'maxScore',
    required: false,
    schema: { type: 'integer', minimum: 0, maximum: 100 },
  })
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
  @ApiOkResponse({ standardSchema: recruiterApplicationListResponseSchema })
  @ApiUnauthorizedResponse({ description: 'UNAUTHENTICATED' })
  @ApiForbiddenResponse({ description: 'FORBIDDEN' })
  @ApiNotFoundResponse({ description: 'JOB_NOT_FOUND' })
  listJobApplications(
    @CurrentUser() user: AuthUser,
    @Param('jobId', { schema: uuidParamSchema }) jobId: string,
    @Query({ schema: jobApplicationsQuerySchema }) query: JobApplicationsQuery,
  ): Promise<RecruiterApplicationListResponse> {
    return this.applications.listJobApplications(user.id, jobId, query);
  }

  @Post('applications/:id/rescore')
  @Roles('RECRUITER')
  @HttpCode(HttpStatus.ACCEPTED)
  @ApiOperation({ summary: 'Chấm lại một đơn ứng tuyển (AI-02 AC3)' })
  @ApiAcceptedResponse({ standardSchema: rescoreApplicationResponseSchema })
  @ApiUnauthorizedResponse({ description: 'UNAUTHENTICATED' })
  @ApiForbiddenResponse({ description: 'FORBIDDEN' })
  @ApiNotFoundResponse({ description: 'APPLICATION_NOT_FOUND' })
  @ApiUnprocessableEntityResponse({ description: 'AI_TASK_IN_PROGRESS' })
  @ApiTooManyRequestsResponse({ description: 'RESCORE_LIMIT_REACHED' })
  rescoreApplication(
    @CurrentUser() user: AuthUser,
    @Param('id', { schema: uuidParamSchema }) id: string,
  ): Promise<RescoreApplicationResponse> {
    return this.applications.rescoreApplication(user.id, id);
  }

  @Post('jobs/:jobId/applications/rescore')
  @Roles('RECRUITER')
  @HttpCode(HttpStatus.ACCEPTED)
  @ApiOperation({ summary: 'Chấm lại tất cả đơn của tin (JOB-03 AC6)' })
  @ApiAcceptedResponse({ standardSchema: rescoreJobApplicationsResponseSchema })
  @ApiUnauthorizedResponse({ description: 'UNAUTHENTICATED' })
  @ApiForbiddenResponse({ description: 'FORBIDDEN' })
  @ApiNotFoundResponse({ description: 'JOB_NOT_FOUND' })
  @ApiTooManyRequestsResponse({ description: 'RESCORE_ALL_LIMIT_REACHED' })
  rescoreJobApplications(
    @CurrentUser() user: AuthUser,
    @Param('jobId', { schema: uuidParamSchema }) jobId: string,
  ): Promise<RescoreJobApplicationsResponse> {
    return this.applications.rescoreJobApplications(user.id, jobId);
  }
}
