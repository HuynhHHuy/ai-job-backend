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
  ApiBearerAuth,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiQuery,
  ApiTags,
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
  myApplicationsQuerySchema,
  submitApplicationBodySchema,
  type CandidateApplicationListResponse,
  type CandidateApplicationResponse,
  type MyApplicationsQuery,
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
}
