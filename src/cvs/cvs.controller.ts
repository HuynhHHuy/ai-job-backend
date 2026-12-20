import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  UploadedFile as NestUploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import {
  ApiAcceptedResponse,
  ApiBearerAuth,
  ApiBody,
  ApiConsumes,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiPayloadTooLargeResponse,
  ApiTags,
  ApiTooManyRequestsResponse,
  ApiUnauthorizedResponse,
  ApiUnprocessableEntityResponse,
} from '@nestjs/swagger';
import {
  CurrentUser,
  type AuthUser,
} from '../auth/decorators/current-user.decorator.js';
import { Roles } from '../auth/decorators/roles.decorator.js';
import {
  cvDetailSchema,
  cvDownloadUrlResponseSchema,
  cvIdParamSchema,
  cvListResponseSchema,
  cvSummarySchema,
  reparseCvResponseSchema,
  setDefaultCvSchema,
  type CvDetailResponse,
  type CvDownloadUrlResponse,
  type CvListResponse,
  type CvSummaryResponse,
  type ReparseCvResponse,
  type SetDefaultCvBody,
} from './cv.schemas.js';
import { CvsService, type UploadedFile } from './cvs.service.js';
import { PdfUploadInterceptor } from './pdf-upload.interceptor.js';

/** Candidate CV management (CV-01, CV-02, api-spec.md section 3.6). */
@ApiTags('cvs')
@ApiBearerAuth()
@Roles('CANDIDATE')
@Controller('cvs')
export class CvsController {
  constructor(private readonly cvs: CvsService) {}

  @Get()
  @ApiOkResponse({ standardSchema: cvListResponseSchema })
  @ApiUnauthorizedResponse({ description: 'UNAUTHENTICATED' })
  @ApiForbiddenResponse({ description: 'FORBIDDEN' })
  listMyCvs(@CurrentUser() user: AuthUser): Promise<CvListResponse> {
    return this.cvs.listMyCvs(user.id);
  }

  @Get(':id')
  @ApiOkResponse({ standardSchema: cvDetailSchema })
  @ApiUnauthorizedResponse({ description: 'UNAUTHENTICATED' })
  @ApiForbiddenResponse({ description: 'FORBIDDEN' })
  @ApiNotFoundResponse({ description: 'CV_NOT_FOUND' })
  getMyCv(
    @CurrentUser() user: AuthUser,
    @Param('id', { schema: cvIdParamSchema }) id: string,
  ): Promise<CvDetailResponse> {
    return this.cvs.getMyCv(user.id, id);
  }

  @Get(':id/download-url')
  @ApiOkResponse({ standardSchema: cvDownloadUrlResponseSchema })
  @ApiUnauthorizedResponse({ description: 'UNAUTHENTICATED' })
  @ApiForbiddenResponse({ description: 'FORBIDDEN' })
  @ApiNotFoundResponse({ description: 'CV_NOT_FOUND' })
  getDownloadUrl(
    @CurrentUser() user: AuthUser,
    @Param('id', { schema: cvIdParamSchema }) id: string,
  ): Promise<CvDownloadUrlResponse> {
    return this.cvs.getDownloadUrl(user.id, id);
  }

  @Post()
  @UseInterceptors(PdfUploadInterceptor)
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['file'],
      properties: {
        file: { type: 'string', format: 'binary' },
      },
    },
  })
  @ApiCreatedResponse({ standardSchema: cvSummarySchema })
  @ApiUnauthorizedResponse({ description: 'UNAUTHENTICATED' })
  @ApiForbiddenResponse({ description: 'FORBIDDEN' })
  @ApiPayloadTooLargeResponse({ description: 'FILE_TOO_LARGE' })
  @ApiUnprocessableEntityResponse({ description: 'CV_LIMIT_REACHED' })
  uploadCv(
    @CurrentUser() user: AuthUser,
    @NestUploadedFile() file: UploadedFile | undefined,
  ): Promise<CvSummaryResponse> {
    return this.cvs.uploadCv(user.id, file);
  }

  @Patch(':id')
  @ApiOkResponse({ standardSchema: cvSummarySchema })
  @ApiUnauthorizedResponse({ description: 'UNAUTHENTICATED' })
  @ApiForbiddenResponse({ description: 'FORBIDDEN' })
  @ApiNotFoundResponse({ description: 'CV_NOT_FOUND' })
  setDefaultCv(
    @CurrentUser() user: AuthUser,
    @Param('id', { schema: cvIdParamSchema }) id: string,
    @Body({ schema: setDefaultCvSchema }) _body: SetDefaultCvBody,
  ): Promise<CvSummaryResponse> {
    return this.cvs.setDefaultCv(user.id, id);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiNoContentResponse()
  @ApiUnauthorizedResponse({ description: 'UNAUTHENTICATED' })
  @ApiForbiddenResponse({ description: 'FORBIDDEN' })
  @ApiNotFoundResponse({ description: 'CV_NOT_FOUND' })
  deleteMyCv(
    @CurrentUser() user: AuthUser,
    @Param('id', { schema: cvIdParamSchema }) id: string,
  ): Promise<void> {
    return this.cvs.deleteMyCv(user.id, id);
  }

  @Post(':id/reparse')
  @HttpCode(HttpStatus.ACCEPTED)
  @ApiAcceptedResponse({ standardSchema: reparseCvResponseSchema })
  @ApiUnauthorizedResponse({ description: 'UNAUTHENTICATED' })
  @ApiForbiddenResponse({ description: 'FORBIDDEN' })
  @ApiNotFoundResponse({ description: 'CV_NOT_FOUND' })
  @ApiUnprocessableEntityResponse({ description: 'CV_NOT_REPARSABLE' })
  @ApiTooManyRequestsResponse({ description: 'REPARSE_LIMIT_REACHED' })
  reparseCv(
    @CurrentUser() user: AuthUser,
    @Param('id', { schema: cvIdParamSchema }) id: string,
  ): Promise<ReparseCvResponse> {
    return this.cvs.reparseCv(user.id, id);
  }
}
