import { createHash } from 'node:crypto';
import { z } from 'zod';
import type { ParsedCv } from '../../cvs/cv.schemas.js';
import { redactPii } from '../pii-redactor.js';

/** Bump whenever match prompt wording or schema changes to invalidate ai_cache. */
export const APPLICATION_MATCH_PROMPT_VERSION = 'match-v1';

const scoreIntSchema = z.number().int().min(0).max(100);

/** Structured match output returned by the LLM (AI-02 AC1, erd.md 3). */
export const matchLlmOutputSchema = z.object({
  score: scoreIntSchema,
  subScores: z.object({
    skills: scoreIntSchema,
    experience: scoreIntSchema,
    education: scoreIntSchema,
    level: scoreIntSchema,
  }),
  strengths: z.array(z.string()).max(10),
  gaps: z.array(z.string()).max(10),
  matchedSkills: z.array(z.string()),
  missingRequiredSkills: z.array(z.string()),
  missingNiceToHaveSkills: z.array(z.string()),
  summary: z.string().trim().min(1).max(1000),
});

export type MatchLlmOutput = z.infer<typeof matchLlmOutputSchema>;

/** Shape stored in `applications.match_result` JSONB (erd.md section 3). */
export const storedMatchResultSchema = z.object({
  subScores: matchLlmOutputSchema.shape.subScores,
  strengths: z.array(z.string()),
  gaps: z.array(z.string()),
  matchedSkills: z.array(z.string()),
  missingRequiredSkills: z.array(z.string()),
  missingNiceToHaveSkills: z.array(z.string()),
  summary: z.string(),
  promptVersion: z.string(),
  jobContentHash: z.string(),
});

export type StoredMatchResult = z.infer<typeof storedMatchResultSchema>;

export const APPLICATION_MATCH_JSON_SCHEMA = z.toJSONSchema(
  matchLlmOutputSchema,
) as Record<string, unknown>;

export interface MatchJobInput {
  title: string;
  level: string;
  workMode: string;
  requiredSkills: readonly string[];
  niceToHaveSkills: readonly string[];
  requirements: string;
  description: string;
}

export interface SanitizedCvForMatch {
  summary: string | null;
  skills: string[];
  experiences: Array<{
    company: string;
    title: string;
    startDate: string | null;
    endDate: string | null;
    description: string | null;
  }>;
  education: Array<{
    school: string;
    degree: string | null;
    major: string | null;
    startDate: string | null;
    endDate: string | null;
  }>;
  certifications: string[];
  languages: string[];
  totalYearsExperience: number | null;
}

function escapeRegExp(value: string): string {
  return value.replaceAll(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function normalizeSkillList(skills: readonly string[]): string[] {
  return [
    ...new Set(skills.map((s) => s.trim().toLowerCase()).filter(Boolean)),
  ].sort();
}

function normalizeText(value: string): string {
  return value.replaceAll('\r\n', '\n').replaceAll('\r', '\n').trim();
}

/**
 * Strips all candidate PII (`fullName`, `email`, `phone`) and redacts any
 * emails, phones, or embedded `fullName` mentions in free text before scoring
 * (AI-02, NFR-11).
 */
export function sanitizeCvForMatching(parsed: ParsedCv): SanitizedCvForMatch {
  const trimmedName = parsed.fullName?.trim() ?? '';
  const nameRegex =
    trimmedName.length >= 2
      ? new RegExp(escapeRegExp(trimmedName), 'giu')
      : null;

  const clean = (text: string): string => {
    const noContact = redactPii(text);
    return nameRegex ? noContact.replace(nameRegex, '[NAME]') : noContact;
  };

  return {
    summary: parsed.summary ? clean(parsed.summary) : null,
    skills: normalizeSkillList(parsed.skills.map(clean)),
    experiences: parsed.experiences.map((exp) => ({
      company: clean(exp.company),
      title: clean(exp.title),
      startDate: exp.startDate,
      endDate: exp.endDate,
      description: exp.description ? clean(exp.description) : null,
    })),
    education: parsed.education.map((edu) => ({
      school: clean(edu.school),
      degree: edu.degree ? clean(edu.degree) : null,
      major: edu.major ? clean(edu.major) : null,
      startDate: edu.startDate,
      endDate: edu.endDate,
    })),
    certifications: parsed.certifications.map(clean),
    languages: parsed.languages.map(clean),
    totalYearsExperience: parsed.totalYearsExperience,
  };
}

/**
 * Deterministic SHA-256 of the JD fields that affect scoring & embeddings
 * (erd.md section 3: used for `match_result.jobContentHash` and `match.isStale`).
 */
export function computeJobContentHash(job: MatchJobInput): string {
  const canonical = JSON.stringify({
    title: normalizeText(job.title),
    level: job.level,
    workMode: job.workMode,
    requiredSkills: normalizeSkillList(job.requiredSkills),
    niceToHaveSkills: normalizeSkillList(job.niceToHaveSkills),
    requirements: normalizeText(job.requirements),
    description: normalizeText(job.description),
  });
  return createHash('sha256').update(canonical, 'utf8').digest('hex');
}

/** Deterministic cache key for `ai_cache` (`task = MATCH`). */
export function computeMatchInputHash(
  parsedCv: ParsedCv,
  job: MatchJobInput,
): string {
  const sanitized = sanitizeCvForMatching(parsedCv);
  const payload = JSON.stringify({
    cv: sanitized,
    jobContentHash: computeJobContentHash(job),
  });
  return createHash('sha256').update(payload, 'utf8').digest('hex');
}

export const APPLICATION_MATCH_SYSTEM_INSTRUCTION = [
  'You are an objective technical recruiter evaluating how well an anonymized candidate CV matches a job description.',
  'Return strict JSON following the provided schema.',
  'Scoring rules:',
  '- Compute integer scores from 0 to 100 for `score` and each of `subScores` (`skills`, `experience`, `education`, `level`).',
  '- Treat `requiredSkills` as high priority: missing required skills must substantially lower `subScores.skills` and overall `score`.',
  '- Treat `niceToHaveSkills` as bonus only: missing nice-to-have skills should not heavily penalize the candidate.',
  '- Populate `matchedSkills`, `missingRequiredSkills`, and `missingNiceToHaveSkills` using lowercase skill names from the job description.',
  '- Write `strengths` (at most 10 items), `gaps` (at most 10 items), and `summary` (non-empty, at most 1000 chars) concisely in Vietnamese, grounded strictly in facts from the CV and JD.',
  '- Never assume, infer, or factor in personal identity, name, gender, age, nationality, or contact details.',
].join('\n');

export function buildApplicationMatchPrompt(input: {
  cv: ParsedCv;
  job: MatchJobInput;
}): string {
  const sanitizedCv = sanitizeCvForMatching(input.cv);
  const jobPayload = {
    title: redactPii(input.job.title),
    level: input.job.level,
    workMode: input.job.workMode,
    requiredSkills: normalizeSkillList(input.job.requiredSkills),
    niceToHaveSkills: normalizeSkillList(input.job.niceToHaveSkills),
    requirements: redactPii(input.job.requirements),
    description: redactPii(input.job.description),
  };

  return [
    'Evaluate the match between this Job Description and this Anonymized Candidate Profile.',
    '',
    '### Job Description',
    JSON.stringify(jobPayload, null, 2),
    '',
    '### Anonymized Candidate Profile',
    JSON.stringify(sanitizedCv, null, 2),
  ].join('\n');
}
