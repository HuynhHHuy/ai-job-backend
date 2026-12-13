import { Injectable } from '@nestjs/common';
import type {
  JobLevel,
  JobStatus,
  WorkMode,
} from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { JobRow, PublicJobRow } from './job.schemas.js';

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

  /**
   * Public job detail (JOB-06): returns OPEN or CLOSED jobs that are neither
   * hidden by admin nor soft-deleted. DRAFT jobs return null (404).
   */
  findPublicById(id: string): Promise<PublicJobRow | null> {
    return this.prisma.job.findFirst({
      where: {
        id,
        status: { in: ['OPEN', 'CLOSED'] },
        hiddenAt: null,
        deletedAt: null,
      },
      select: {
        id: true,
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
        company: {
          select: {
            id: true,
            name: true,
            description: true,
            website: true,
            address: true,
            size: true,
          },
        },
      },
    });
  }

  /**
   * Returns true if the candidate already applied to this job (W02).
   * The `applications` table is introduced in S3-04.
   */
  hasCandidateApplied(_jobId: string, _candidateId: string): Promise<boolean> {
    return Promise.resolve(false);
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

  updateStatus(
    id: string,
    status: JobStatus,
    publishedAt?: Date,
  ): Promise<JobRow> {
    return this.prisma.job.update({
      where: { id },
      data: publishedAt ? { status, publishedAt } : { status },
      select: JOB_COLUMNS,
    });
  }

  async softDelete(id: string, deletedAt: Date): Promise<void> {
    await this.prisma.job.update({
      where: { id },
      data: { deletedAt },
      select: { id: true },
    });
  }

  /**
   * Returns true if the job already has at least one application (JOB-03 AC3).
   * The `applications` table is introduced in S3-04.
   */
  hasApplications(_jobId: string): Promise<boolean> {
    return Promise.resolve(false);
  }
}
