import { DelayedError, UnrecoverableError, type Job } from 'bullmq';
import { describe, expect, it, vi } from 'vitest';
import { AiProviderError } from '../ai/ai-provider.interface.js';
import type { AiService } from '../ai/ai.service.js';
import type { ParsedCv } from '../cvs/cv.schemas.js';
import {
  ApplicationScoreProcessor,
  CV_WAIT_MAX_MS,
  type ApplicationScoreJobData,
} from './application-score.processor.js';
import type { ApplicationsRepository } from './applications.repository.js';

const VALID_PARSED_CV: ParsedCv = {
  fullName: 'Nguyen An',
  email: 'an@example.vn',
  phone: '0912345678',
  summary: 'Backend Engineer',
  skills: ['nodejs', 'postgresql'],
  experiences: [],
  education: [],
  certifications: [],
  languages: ['Vietnamese'],
  totalYearsExperience: 3,
};

const MATCH_OUTPUT = {
  score: 82,
  subScores: { skills: 85, experience: 80, education: 80, level: 82 },
  strengths: ['Mạnh NodeJS'],
  gaps: ['Thiếu Docker'],
  matchedSkills: ['nodejs', 'postgresql'],
  missingRequiredSkills: [],
  missingNiceToHaveSkills: ['docker'],
  summary: 'Phù hợp tốt',
};

function makeClaimed(
  cvAiStatus: 'PENDING' | 'PROCESSING' | 'DONE' | 'FAILED' = 'DONE',
  parsed: unknown = cvAiStatus === 'DONE' ? VALID_PARSED_CV : null,
) {
  return {
    id: 'app-1',
    candidateId: 'cand-1',
    cv: { id: 'cv-1', aiStatus: cvAiStatus, parsed },
    job: {
      title: 'Backend Engineer',
      level: 'MIDDLE' as const,
      workMode: 'HYBRID' as const,
      requiredSkills: ['nodejs', 'postgresql'],
      niceToHaveSkills: ['docker'],
      requirements: 'NodeJS',
      description: 'Build APIs',
    },
  };
}

function makeHarness(claimed: ReturnType<typeof makeClaimed> | null = makeClaimed('DONE')) {
  const repo = {
    claimForScoring: vi.fn().mockResolvedValue(claimed),
    resetToPendingForRetry: vi.fn().mockResolvedValue(undefined),
    markScoreDone: vi.fn().mockResolvedValue(undefined),
    markScoreFailed: vi.fn().mockResolvedValue(undefined),
  };
  const ai = {
    runStructured: vi.fn().mockResolvedValue({
      data: MATCH_OUTPUT,
      model: 'fake-llm-v1',
      cacheHit: false,
    }),
  };
  const processor = new ApplicationScoreProcessor(
    repo as unknown as ApplicationsRepository,
    ai as unknown as AiService,
  );
  return { processor, repo, ai };
}

function makeJob(
  data: ApplicationScoreJobData,
  overrides: { attemptsMade?: number; attempts?: number } = {},
) {
  const updateData = vi.fn().mockResolvedValue(undefined);
  const moveToDelayed = vi.fn().mockResolvedValue(undefined);
  const job = {
    data,
    attemptsMade: overrides.attemptsMade ?? 0,
    opts: { attempts: overrides.attempts ?? 3 },
    updateData,
    moveToDelayed,
  } as unknown as Job<ApplicationScoreJobData>;
  return { job, updateData, moveToDelayed };
}

describe('ApplicationScoreProcessor (S5-02)', () => {
  it('scores application when CV is DONE (keeping ai_cache enabled even with force=true)', async () => {
    const { processor, repo, ai } = makeHarness(makeClaimed('DONE'));
    const { job } = makeJob({ applicationId: 'app-1', force: true });
    await processor.process(job);

    expect(ai.runStructured).toHaveBeenCalledWith(
      expect.objectContaining({ task: 'MATCH', bypassCache: false }),
    );
    expect(repo.markScoreDone).toHaveBeenCalledWith(
      expect.objectContaining({
        id: 'app-1',
        score: 82,
        matchResult: expect.objectContaining({
          summary: 'Phù hợp tốt',
          promptVersion: 'match-v1',
          jobContentHash: expect.stringMatching(/^[0-9a-f]{64}$/),
        }),
      }),
    );
  });

  it('delays via moveToDelayed + DelayedError while CV is PENDING/PROCESSING within 15 min', async () => {
    const { processor, repo, ai } = makeHarness(makeClaimed('PROCESSING'));
    const { job, updateData, moveToDelayed } = makeJob({ applicationId: 'app-1' });

    await expect(processor.process(job, 'tok-1')).rejects.toBeInstanceOf(
      DelayedError,
    );
    expect(repo.resetToPendingForRetry).toHaveBeenCalledWith('app-1');
    expect(updateData).toHaveBeenCalledWith(
      expect.objectContaining({ waitStartedAt: expect.any(Number) }),
    );
    expect(moveToDelayed).toHaveBeenCalledWith(expect.any(Number), 'tok-1');
    expect(ai.runStructured).not.toHaveBeenCalled();
  });

  it('marks AI_CV_NOT_PARSED on 15-min timeout, failed CV, or invalid stored parsed CV', async () => {
    const timedOut = makeHarness(makeClaimed('PENDING'));
    const { job: oldJob } = makeJob({
      applicationId: 'app-1',
      waitStartedAt: Date.now() - CV_WAIT_MAX_MS - 1_000,
    });
    await expect(timedOut.processor.process(oldJob)).rejects.toBeInstanceOf(
      UnrecoverableError,
    );
    expect(timedOut.repo.markScoreFailed).toHaveBeenCalledWith(
      'app-1',
      'AI_CV_NOT_PARSED',
      expect.any(String),
    );

    const failedCv = makeHarness(makeClaimed('FAILED'));
    await expect(
      failedCv.processor.process(makeJob({ applicationId: 'app-1' }).job),
    ).rejects.toBeInstanceOf(UnrecoverableError);
    expect(failedCv.repo.markScoreFailed).toHaveBeenCalledWith(
      'app-1',
      'AI_CV_NOT_PARSED',
      expect.any(String),
    );

    const corruptCv = makeHarness(makeClaimed('DONE', { broken: true }));
    await expect(
      corruptCv.processor.process(makeJob({ applicationId: 'app-1' }).job),
    ).rejects.toBeInstanceOf(UnrecoverableError);
    expect(corruptCv.repo.markScoreFailed).toHaveBeenCalledWith(
      'app-1',
      'AI_CV_NOT_PARSED',
      expect.any(String),
    );
  });

  it('retries transient errors, marks FAILED on final or non-retryable errors, and skips when unclaimed', async () => {
    const { processor, repo, ai } = makeHarness(makeClaimed('DONE'));
    ai.runStructured.mockRejectedValueOnce(
      new AiProviderError('AI_TIMEOUT', 'timeout', true),
    );

    await expect(
      processor.process(makeJob({ applicationId: 'app-1' }, { attemptsMade: 0, attempts: 3 }).job),
    ).rejects.toThrow('timeout');
    expect(repo.resetToPendingForRetry).toHaveBeenCalledWith('app-1');
    expect(repo.markScoreFailed).not.toHaveBeenCalled();

    ai.runStructured.mockRejectedValueOnce(
      new AiProviderError('AI_TIMEOUT', 'timeout-final', true),
    );
    await expect(
      processor.process(makeJob({ applicationId: 'app-1' }, { attemptsMade: 2, attempts: 3 }).job),
    ).rejects.toThrow('timeout-final');
    expect(repo.markScoreFailed).toHaveBeenCalledWith(
      'app-1',
      'AI_FAILED',
      expect.any(String),
    );

    ai.runStructured.mockRejectedValueOnce(
      new AiProviderError('AI_RATE_LIMITED', 'daily limit', false),
    );
    await expect(
      processor.process(makeJob({ applicationId: 'app-1' }, { attemptsMade: 0, attempts: 3 }).job),
    ).rejects.toBeInstanceOf(UnrecoverableError);

    const skipped = makeHarness(null);
    await skipped.processor.process(makeJob({ applicationId: 'app-1' }).job);
    expect(skipped.ai.runStructured).not.toHaveBeenCalled();
  });
});
