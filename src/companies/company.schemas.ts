import { z } from 'zod';

/** Company headcount buckets (erd.md section 2, JOB-01). */
export const companySizeSchema = z.enum([
  'S_1_10',
  'S_11_50',
  'S_51_200',
  'S_201_1000',
  'S_1000_PLUS',
]);

export type CompanySizeValue = z.infer<typeof companySizeSchema>;

/**
 * `Company` of api-spec.md section 3.3. Built field by field from the row so
 * internal fields such as `ownerId` never leak.
 */
export const companySchema = z
  .object({
    id: z.uuid(),
    name: z.string(),
    description: z.string().nullable(),
    website: z.string().nullable(),
    address: z.string().nullable(),
    size: companySizeSchema.nullable(),
    createdAt: z.iso.datetime(),
    updatedAt: z.iso.datetime(),
  })
  .meta({ id: 'Company' });

export type CompanyResponse = z.infer<typeof companySchema>;

/** Temporary length limits from api-spec.md section 3.3 (OQ-21). */
const companyNameSchema = z.string().trim().min(2).max(150);
const companyDescriptionSchema = z.string().trim().max(5000);
const companyWebsiteSchema = z
  .string()
  .trim()
  .max(255)
  .check(z.url({ protocol: /^https?$/ }));
const companyAddressSchema = z.string().trim().max(255);

export const createCompanySchema = z
  .strictObject({
    name: companyNameSchema,
    description: companyDescriptionSchema.nullable().optional(),
    website: companyWebsiteSchema.nullable().optional(),
    address: companyAddressSchema.nullable().optional(),
    size: companySizeSchema.nullable().optional(),
  })
  .meta({ id: 'CreateCompanyBody' });

export type CreateCompanyBody = z.infer<typeof createCompanySchema>;

export const updateCompanySchema = z
  .strictObject({
    name: companyNameSchema.optional(),
    description: companyDescriptionSchema.nullable().optional(),
    website: companyWebsiteSchema.nullable().optional(),
    address: companyAddressSchema.nullable().optional(),
    size: companySizeSchema.nullable().optional(),
  })
  .meta({ id: 'UpdateCompanyBody' });

export type UpdateCompanyBody = z.infer<typeof updateCompanySchema>;

/** The columns `toCompanyResponse` reads. */
export interface CompanyRow {
  id: string;
  name: string;
  description: string | null;
  website: string | null;
  address: string | null;
  size: CompanySizeValue | null;
  createdAt: Date;
  updatedAt: Date;
}

export function toCompanyResponse(company: CompanyRow): CompanyResponse {
  return {
    id: company.id,
    name: company.name,
    description: company.description,
    website: company.website,
    address: company.address,
    size: company.size,
    createdAt: company.createdAt.toISOString(),
    updatedAt: company.updatedAt.toISOString(),
  };
}
