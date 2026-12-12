import { Injectable } from '@nestjs/common';
import type { CompanySize } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { CompanyRow } from './company.schemas.js';

const COMPANY_COLUMNS = {
  id: true,
  name: true,
  description: true,
  website: true,
  address: true,
  size: true,
  createdAt: true,
  updatedAt: true,
} as const;

export interface NewCompany {
  ownerId: string;
  name: string;
  description?: string | null;
  website?: string | null;
  address?: string | null;
  size?: CompanySize | null;
}

export interface UpdateCompanyData {
  name?: string;
  description?: string | null;
  website?: string | null;
  address?: string | null;
  size?: CompanySize | null;
}

/** Queries on `companies`. Each recruiter owns at most one company (BR-02). */
@Injectable()
export class CompaniesRepository {
  constructor(private readonly prisma: PrismaService) {}

  findByOwnerId(ownerId: string): Promise<CompanyRow | null> {
    return this.prisma.company.findUnique({
      where: { ownerId },
      select: COMPANY_COLUMNS,
    });
  }

  /** Throws Prisma P2002 when the recruiter already owns a company (BR-02). */
  create(data: NewCompany): Promise<CompanyRow> {
    return this.prisma.company.create({ data, select: COMPANY_COLUMNS });
  }

  /** Throws Prisma P2025 when the recruiter has no company yet. */
  updateByOwnerId(
    ownerId: string,
    data: UpdateCompanyData,
  ): Promise<CompanyRow> {
    return this.prisma.company.update({
      where: { ownerId },
      data,
      select: COMPANY_COLUMNS,
    });
  }
}
