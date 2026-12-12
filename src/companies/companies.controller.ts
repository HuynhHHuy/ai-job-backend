import { Body, Controller, Get, Patch, Post } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiConflictResponse,
  ApiCreatedResponse,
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
import { CompaniesService } from './companies.service.js';
import {
  companySchema,
  createCompanySchema,
  updateCompanySchema,
  type CompanyResponse,
  type CreateCompanyBody,
  type UpdateCompanyBody,
} from './company.schemas.js';

/** Recruiter company profile (JOB-01, api-spec.md section 3.3). */
@ApiTags('companies')
@ApiBearerAuth()
@Roles('RECRUITER')
@Controller('me/company')
export class CompaniesController {
  constructor(private readonly companies: CompaniesService) {}

  @Get()
  @ApiOkResponse({ standardSchema: companySchema })
  @ApiUnauthorizedResponse({ description: 'UNAUTHENTICATED' })
  @ApiForbiddenResponse({ description: 'FORBIDDEN' })
  @ApiNotFoundResponse({ description: 'COMPANY_NOT_FOUND' })
  getMyCompany(@CurrentUser() user: AuthUser): Promise<CompanyResponse> {
    return this.companies.getMyCompany(user.id);
  }

  @Post()
  @ApiCreatedResponse({ standardSchema: companySchema })
  @ApiUnauthorizedResponse({ description: 'UNAUTHENTICATED' })
  @ApiForbiddenResponse({ description: 'FORBIDDEN' })
  @ApiConflictResponse({ description: 'COMPANY_ALREADY_EXISTS' })
  createMyCompany(
    @CurrentUser() user: AuthUser,
    @Body({ schema: createCompanySchema }) body: CreateCompanyBody,
  ): Promise<CompanyResponse> {
    return this.companies.createMyCompany(user.id, body);
  }

  @Patch()
  @ApiOkResponse({ standardSchema: companySchema })
  @ApiUnauthorizedResponse({ description: 'UNAUTHENTICATED' })
  @ApiForbiddenResponse({ description: 'FORBIDDEN' })
  @ApiNotFoundResponse({ description: 'COMPANY_NOT_FOUND' })
  updateMyCompany(
    @CurrentUser() user: AuthUser,
    @Body({ schema: updateCompanySchema }) body: UpdateCompanyBody,
  ): Promise<CompanyResponse> {
    return this.companies.updateMyCompany(user.id, body);
  }
}
