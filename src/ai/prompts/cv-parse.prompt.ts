import { z } from 'zod';

/** Bump whenever prompt wording or output schema changes to invalidate ai_cache. */
export const CV_PARSE_PROMPT_VERSION = 'cv-parse-v1';

/**
 * Structured CV schema returned by the LLM (OQ-17).
 * `email` and `phone` are intentionally excluded here because they are extracted
 * via regex and never sent to the LLM (NFR-11).
 */
export const cvParseLlmOutputSchema = z.object({
  fullName: z.string().nullable(),
  summary: z.string().nullable(),
  skills: z.array(z.string()),
  experiences: z.array(
    z.object({
      company: z.string(),
      title: z.string(),
      startDate: z.string().nullable(),
      endDate: z.string().nullable(),
      description: z.string().nullable(),
    }),
  ),
  education: z.array(
    z.object({
      school: z.string(),
      degree: z.string().nullable(),
      major: z.string().nullable(),
      startDate: z.string().nullable(),
      endDate: z.string().nullable(),
    }),
  ),
  certifications: z.array(z.string()),
  languages: z.array(z.string()),
  totalYearsExperience: z.number().min(0).max(60).nullable(),
});

export type CvParseLlmOutput = z.infer<typeof cvParseLlmOutputSchema>;

export const CV_PARSE_JSON_SCHEMA = z.toJSONSchema(
  cvParseLlmOutputSchema,
) as Record<string, unknown>;

export const CV_PARSE_SYSTEM_INSTRUCTION = [
  'You extract structured resume data into JSON strictly following the provided schema.',
  'Rules:',
  '- Extract only facts explicitly stated in the resume text. Never invent experience, skills, or degrees.',
  '- Normalize technical skills to concise lowercase strings (e.g. "nodejs", "postgresql", "react").',
  '- Format experience and education dates as YYYY-MM when month is known, or YYYY if only year is known, or null if absent.',
  '- Keep summary and descriptions concise and in the resume language.',
  '- Do not include email addresses or phone numbers in any field.',
].join('\n');

export function buildCvParsePrompt(redactedCvText: string): string {
  return `Extract structured information from the following resume text:\n\n${redactedCvText}`;
}
