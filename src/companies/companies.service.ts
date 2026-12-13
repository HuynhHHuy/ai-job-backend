import { Injectable } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client.js';
import { CompaniesErrors } from './companies.errors.js';
import { CompaniesRepository } from './companies.repository.js';
import {
  toCompanyResponse,
  type CompanyResponse,
  type CreateCompanyBody,
  type UpdateCompanyBody,
} from './company.schemas.js';

/**
 * Recruiter's own company profile (JOB-01, BR-02, api-spec.md section 3.3).
 * Throws `AppError`; knows nothing of HTTP.
 */
@Injectable()
export class CompaniesService {
  constructor(private readonly companies: CompaniesRepository) {}

  async getMyCompany(ownerId: string): Promise<CompanyResponse> {
    const company = await this.companies.findByOwnerId(ownerId);
    if (!company) {
      throw CompaniesErrors.companyNotFound();
    }
    return toCompanyResponse(company);
  }

  async createMyCompany(
    ownerId: string,
    body: CreateCompanyBody,
  ): Promise<CompanyResponse> {
    try {
      const company = await this.companies.create({
        ownerId,
        name: body.name,
        description: body.description ?? null,
        website: body.website ?? null,
        address: body.address ?? null,
        size: body.size ?? null,
      });
      return toCompanyResponse(company);
    } catch (error) {
      // companies.owner_id is unique: one company per recruiter (BR-02).
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw CompaniesErrors.companyAlreadyExists();
      }
      throw error;
    }
  }

  async updateMyCompany(
    ownerId: string,
    body: UpdateCompanyBody,
  ): Promise<CompanyResponse> {
    try {
      const company = await this.companies.updateByOwnerId(ownerId, body);
      return toCompanyResponse(company);
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2025'
      ) {
        throw CompaniesErrors.companyNotFound();
      }
      throw error;
    }
  }
}
