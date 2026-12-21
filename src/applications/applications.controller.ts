import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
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
  bulkRejectBodySchema,
  bulkRejectResponseSchema,
  candidateApplicationListResponseSchema,
  candidateApplicationSchema,
  changeApplicationStatusBodySchema,
  jobApplicationsQuerySchema,
  myApplicationsQuerySchema,
  recruiterApplicationDetailSchema,
  recruiterApplicationItemSchema,
  recruiterApplicationListResponseSchema,
  rescoreApplicationResponseSchema,
  rescoreJobApplicationsResponseSchema,
  submitApplicationBodySchema,
  type BulkRejectBody,
  type BulkRejectResponse,
  type CandidateApplicationListResponse,
  type CandidateApplicationResponse,
  type ChangeApplicationStatusBody,
  type JobApplicationsQuery,
  type MyApplicationsQuery,
  type RecruiterApplicationDetailResponse,
  type RecruiterApplicationItemResponse,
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

  @Get('applications/:id')
  @Roles('RECRUITER')
  @ApiOperation({ summary: 'Chi tiết đơn ứng tuyển cho nhà tuyển dụng (APP-05)' })
  @ApiOkResponse({ standardSchema: recruiterApplicationDetailSchema })
  @ApiUnauthorizedResponse({ description: 'UNAUTHENTICATED' })
  @ApiForbiddenResponse({ description: 'FORBIDDEN' })
  @ApiNotFoundResponse({ description: 'APPLICATION_NOT_FOUND' })
  getApplicationDetail(
    @CurrentUser() user: AuthUser,
    @Param('id', { schema: uuidParamSchema }) id: string,
  ): Promise<RecruiterApplicationDetailResponse> {
    return this.applications.getApplicationDetail(user.id, id);
  }

  @Post('applications/:id/open')
  @Roles('RECRUITER')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Đánh dấu đã mở đơn (SUBMITTED -> REVIEWING, APP-05 AC3)' })
  @ApiOkResponse({ standardSchema: recruiterApplicationItemSchema })
  @ApiUnauthorizedResponse({ description: 'UNAUTHENTICATED' })
  @ApiForbiddenResponse({ description: 'FORBIDDEN' })
  @ApiNotFoundResponse({ description: 'APPLICATION_NOT_FOUND' })
  openApplication(
    @CurrentUser() user: AuthUser,
    @Param('id', { schema: uuidParamSchema }) id: string,
  ): Promise<RecruiterApplicationItemResponse> {
    return this.applications.openApplication(user.id, id);
  }

  @Patch('applications/:id/status')
  @Roles('RECRUITER')
  @ApiOperation({ summary: 'Đổi trạng thái đơn ứng tuyển theo BR-05 (APP-05)' })
  @ApiOkResponse({ standardSchema: recruiterApplicationItemSchema })
  @ApiUnauthorizedResponse({ description: 'UNAUTHENTICATED' })
  @ApiForbiddenResponse({ description: 'FORBIDDEN' })
  @ApiNotFoundResponse({ description: 'APPLICATION_NOT_FOUND' })
  @ApiUnprocessableEntityResponse({ description: 'INVALID_STATUS_TRANSITION' })
  changeApplicationStatus(
    @CurrentUser() user: AuthUser,
    @Param('id', { schema: uuidParamSchema }) id: string,
    @Body({ schema: changeApplicationStatusBodySchema })
    body: ChangeApplicationStatusBody,
  ): Promise<RecruiterApplicationItemResponse> {
    return this.applications.changeApplicationStatus(user.id, id, body);
  }

  @Post('jobs/:jobId/applications/bulk-reject')
  @Roles('RECRUITER')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Loại nhiều đơn ứng tuyển cùng lúc (APP-06)' })
  @ApiOkResponse({ standardSchema: bulkRejectResponseSchema })
  @ApiUnauthorizedResponse({ description: 'UNAUTHENTICATED' })
  @ApiForbiddenResponse({ description: 'FORBIDDEN' })
  @ApiNotFoundResponse({ description: 'JOB_NOT_FOUND' })
  bulkRejectApplications(
    @CurrentUser() user: AuthUser,
    @Param('jobId', { schema: uuidParamSchema }) jobId: string,
    @Body({ schema: bulkRejectBodySchema }) body: BulkRejectBody,
  ): Promise<BulkRejectResponse> {
    return this.applications.bulkRejectApplications(user.id, jobId, body);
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
