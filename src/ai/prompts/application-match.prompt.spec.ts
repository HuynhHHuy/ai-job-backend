import { describe, expect, it } from 'vitest';
import type { ParsedCv } from '../../cvs/cv.schemas.js';
import { FakeAiProvider } from '../fake-ai.provider.js';
import {
  APPLICATION_MATCH_JSON_SCHEMA,
  APPLICATION_MATCH_PROMPT_VERSION,
  buildApplicationMatchPrompt,
  computeJobContentHash,
  computeMatchInputHash,
  matchLlmOutputSchema,
  sanitizeCvForMatching,
  storedMatchResultSchema,
  type MatchJobInput,
} from './application-match.prompt.js';

const SAMPLE_CV: ParsedCv = {
  fullName: 'Nguyễn Thị Bảo Mật',
  email: 'baomat.nguyen@example.vn',
  phone: '+84 912 345 678',
  summary:
    'Tôi là Nguyễn Thị Bảo Mật, backend engineer. Liên hệ private@mail.com hoặc 0987.654.321.',
  skills: ['NodeJS', 'PostgreSQL', 'TypeScript'],
  experiences: [
    {
      company: 'Acme Corp',
      title: 'Backend Developer',
      startDate: '2022-01',
      endDate: null,
      description: 'Xây dựng API, hỗ trợ khách hàng qua support@acme.vn.',
    },
  ],
  education: [
    {
      school: 'Đại học Bách Khoa',
      degree: 'Cử nhân',
      major: 'Khoa học máy tính',
      startDate: '2018-09',
      endDate: '2022-06',
    },
  ],
  certifications: ['AWS Certified Developer'],
  languages: ['Tiếng Việt', 'Tiếng Anh'],
  totalYearsExperience: 4,
};

const SAMPLE_JOB: MatchJobInput = {
  title: 'Senior Backend Engineer',
  level: 'SENIOR',
  workMode: 'HYBRID',
  requiredSkills: ['nodejs', 'postgresql'],
  niceToHaveSkills: ['docker', 'kubernetes'],
  requirements: 'Ít nhất 3 năm kinh nghiệm NodeJS. Liên hệ hr@company.vn.',
  description: 'Thiết kế microservices. Hotline 0901 234 567.',
};

describe('application-match.prompt (S5-01, NFR-11)', () => {
  it('excludes candidate name (including embedded mentions), email, phone, and JD PII from prompt', () => {
    const sanitized = sanitizeCvForMatching(SAMPLE_CV);
    expect('fullName' in sanitized).toBe(false);
    expect('email' in sanitized).toBe(false);
    expect('phone' in sanitized).toBe(false);

    const prompt = buildApplicationMatchPrompt({
      cv: SAMPLE_CV,
      job: SAMPLE_JOB,
    });
    expect(prompt).not.toContain('Nguyễn Thị Bảo Mật');
    expect(prompt).not.toContain('baomat.nguyen@example.vn');
    expect(prompt).not.toContain('912 345 678');
    expect(prompt).not.toContain('private@mail.com');
    expect(prompt).not.toContain('0987.654.321');
    expect(prompt).not.toContain('support@acme.vn');
    expect(prompt).not.toContain('hr@company.vn');
    expect(prompt).not.toContain('0901 234 567');

    expect(prompt).toContain('[NAME]');
    expect(prompt).toContain('"requiredSkills"');
    expect(prompt).toContain('"niceToHaveSkills"');
    expect(prompt).toContain('SENIOR');
  });

  it('validates FakeAiProvider MATCH output, storedMatchResultSchema, and rejects invalid edges', async () => {
    const provider = new FakeAiProvider(undefined, { mode: 'normal' });
    const res = await provider.generateStructured({
      task: 'MATCH',
      prompt: buildApplicationMatchPrompt({ cv: SAMPLE_CV, job: SAMPLE_JOB }),
      responseJsonSchema: APPLICATION_MATCH_JSON_SCHEMA,
    });
    const parsed = matchLlmOutputSchema.parse(res.rawJson);
    expect(APPLICATION_MATCH_PROMPT_VERSION).toBe('match-v1');
    expect(
      storedMatchResultSchema.safeParse({
        ...parsed,
        promptVersion: APPLICATION_MATCH_PROMPT_VERSION,
        jobContentHash: computeJobContentHash(SAMPLE_JOB),
      }).success,
    ).toBe(true);

    expect(matchLlmOutputSchema.safeParse({ ...parsed, score: -1 }).success).toBe(false);
    expect(matchLlmOutputSchema.safeParse({ ...parsed, score: 101 }).success).toBe(false);
    expect(matchLlmOutputSchema.safeParse({ ...parsed, score: 75.5 }).success).toBe(false);
    expect(matchLlmOutputSchema.safeParse({ ...parsed, summary: '   ' }).success).toBe(false);
    expect(
      matchLlmOutputSchema.safeParse({
        ...parsed,
        strengths: Array.from({ length: 11 }, (_, i) => `s${i}`),
      }).success,
    ).toBe(false);
  });

  it('keeps hashes invariant to skill ordering, CRLF, and PII-only changes, while reacting to real edits', () => {
    const hash1 = computeJobContentHash(SAMPLE_JOB);
    const hashReordered = computeJobContentHash({
      ...SAMPLE_JOB,
      requiredSkills: ['PostgreSQL', 'nodejs', 'nodejs'],
      requirements: `${SAMPLE_JOB.requirements}\r\n`,
    });
    expect(hash1).toBe(hashReordered);

    const hashChanged = computeJobContentHash({
      ...SAMPLE_JOB,
      requiredSkills: ['nodejs', 'postgresql', 'redis'],
    });
    expect(hash1).not.toBe(hashChanged);

    const cvNoName: ParsedCv = {
      ...SAMPLE_CV,
      fullName: null,
      summary: 'Backend engineer',
      experiences: [
        { company: 'Acme', title: 'Dev', startDate: null, endDate: null, description: null },
      ],
      education: [
        { school: 'BK', degree: null, major: null, startDate: null, endDate: null },
      ],
    };
    const hA = computeMatchInputHash(cvNoName, SAMPLE_JOB);
    const hReorderedCvSkills = computeMatchInputHash(
      { ...cvNoName, skills: ['TypeScript', 'postgresql', 'nodejs'], email: 'other@x.vn' },
      SAMPLE_JOB,
    );
    expect(hA).toBe(hReorderedCvSkills);

    const hChangedExp = computeMatchInputHash(
      { ...cvNoName, totalYearsExperience: 8 },
      SAMPLE_JOB,
    );
    expect(hA).not.toBe(hChangedExp);
  });
});
