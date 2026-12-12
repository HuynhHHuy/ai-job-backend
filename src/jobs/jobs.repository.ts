import { Injectable } from '@nestjs/common';
import type { JobLevel, WorkMode } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { JobRow } from './job.schemas.js';

const JOB_COLUMNS = {
  id: true,
  companyId: true,
  title: true,
  description: true,
  requirements: true,
  requiredSkills: true,
  niceToHaveSkills: true,
  location: true,
  workMode: true,
  level: true,
  salaryMin: true,
  salaryMax: true,
  currency: true,
  deadline: true,
  status: true,
  publishedAt: true,
  hiddenAt: true,
  hiddenReason: true,
  deletedAt: true,
  createdAt: true,
  updatedAt: true,
} as const;

export interface NewJob {
  companyId: string;
  createdById: string;
  title: string;
  description: string;
  requirements: string;
  requiredSkills: string[];
  niceToHaveSkills: string[];
  location: string;
  workMode: WorkMode;
  level: JobLevel;
  salaryMin: number | null;
  salaryMax: number | null;
  currency: string;
  deadline: Date;
}

export interface UpdateJobData {
  title?: string;
  description?: string;
  requirements?: string;
  requiredSkills?: string[];
  niceToHaveSkills?: string[];
  location?: string;
  workMode?: WorkMode;
  level?: JobLevel;
  salaryMin?: number | null;
  salaryMax?: number | null;
  currency?: string;
  deadline?: Date;
}

/** Queries on `jobs`. Soft-deleted rows (`deleted_at IS NOT NULL`) are hidden. */
@Injectable()
export class JobsRepository {
  constructor(private readonly prisma: PrismaService) {}

  findByIdForCompany(id: string, companyId: string): Promise<JobRow | null> {
    return this.prisma.job.findFirst({
      where: { id, companyId, deletedAt: null },
      select: JOB_COLUMNS,
    });
  }

  create(data: NewJob): Promise<JobRow> {
    return this.prisma.job.create({ data, select: JOB_COLUMNS });
  }

  update(id: string, data: UpdateJobData): Promise<JobRow> {
    return this.prisma.job.update({
      where: { id },
      data,
      select: JOB_COLUMNS,
    });
  }
}
