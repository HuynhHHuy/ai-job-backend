import {
  Body,
  Controller,
  Param,
  Patch,
  Post,
  UploadedFile as NestUploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiBody,
  ApiConsumes,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiPayloadTooLargeResponse,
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
  cvIdParamSchema,
  cvSummarySchema,
  setDefaultCvSchema,
  type CvSummaryResponse,
  type SetDefaultCvBody,
} from './cv.schemas.js';
import { CvsService, type UploadedFile } from './cvs.service.js';
import { PdfUploadInterceptor } from './pdf-upload.interceptor.js';

/** Candidate CV upload and default selection (CV-01, api-spec.md section 3.6). */
@ApiTags('cvs')
@ApiBearerAuth()
@Roles('CANDIDATE')
@Controller('cvs')
export class CvsController {
  constructor(private readonly cvs: CvsService) {}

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
}
