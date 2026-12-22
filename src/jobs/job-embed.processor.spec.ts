import { UnrecoverableError, type Job } from 'bullmq';
import { AiProviderError } from '../ai/ai-provider.interface.js';
import type { AiService } from '../ai/ai.service.js';
import { computeJobContentHash } from '../ai/prompts/application-match.prompt.js';
import {
  buildJobEmbeddingText,
  JobEmbedProcessor,
  type JobEmbedJobData,
} from './job-embed.processor.js';
import type { JobsRepository } from './jobs.repository.js';

const MODEL = 'fake-embed-v1@768';
const ROW = {
  id: '01955555-5555-7555-8555-555555555503',
  title: 'Backend Fresher',
  description: 'Xây dựng API.',
  requirements: 'Biết SQL.',
  requiredSkills: ['nodejs'],
  niceToHaveSkills: [],
  workMode: 'HYBRID' as const,
  level: 'FRESHER' as const,
  embeddingModel: null as string | null,
  embeddingHash: null as string | null,
  updatedAt: new Date('2026-12-22T00:00:00.000Z'),
};
const JOB = { data: { jobId: ROW.id } } as Job<JobEmbedJobData>;

function makeHarness(row: typeof ROW | null) {
  const jobs = {
    findOpenForEmbedding: vi.fn().mockResolvedValue(row),
    saveEmbedding: vi.fn().mockResolvedValue(true),
  };
  const ai = {
    embeddingModel: MODEL,
    embed: vi.fn().mockResolvedValue({ vector: [1, 0] }),
  };
  const processor = new JobEmbedProcessor(
    jobs as unknown as JobsRepository,
    ai as unknown as AiService,
  );
  return { processor, jobs, ai };
}

describe('JobEmbedProcessor (S6-04, AI-03 AC1)', () => {
  it('embeds the job content and stores the vector, model, and hash', async () => {
    const { processor, jobs, ai } = makeHarness(ROW);
    await processor.process(JOB);

    expect(ai.embed).toHaveBeenCalledWith({
      text: 'Backend Fresher\nnodejs\nBiết SQL.\nXây dựng API.',
    });
    expect(jobs.saveEmbedding).toHaveBeenCalledWith({
      id: ROW.id,
      expectedUpdatedAt: ROW.updatedAt,
      vector: [1, 0],
      model: MODEL,
      hash: computeJobContentHash(ROW),
    });
  });

  it('skips a job that is gone or already embedded with this model', async () => {
    const embeddingHash = computeJobContentHash(ROW);
    for (const row of [
      null,
      { ...ROW, embeddingHash, embeddingModel: MODEL },
    ]) {
      const { processor, ai } = makeHarness(row);
      await processor.process(JOB);
      expect(ai.embed).not.toHaveBeenCalled();
    }

    const { processor, ai } = makeHarness({
      ...ROW,
      embeddingHash,
      embeddingModel: 'old-model@768',
    });
    await processor.process(JOB);
    expect(ai.embed).toHaveBeenCalledOnce();
  });

  it('retries when the job was edited meanwhile, gives up on permanent AI errors', async () => {
    const edited = makeHarness(ROW);
    edited.jobs.saveEmbedding.mockResolvedValue(false);
    await expect(edited.processor.process(JOB)).rejects.toThrow(/changed/);

    const limited = makeHarness(ROW);
    limited.ai.embed.mockRejectedValue(
      new AiProviderError('AI_RATE_LIMITED', 'daily limit', false),
    );
    await expect(limited.processor.process(JOB)).rejects.toBeInstanceOf(
      UnrecoverableError,
    );
  });

  it('cuts long content from the end, keeping title and skills', () => {
    const text = buildJobEmbeddingText({
      ...ROW,
      description: 'x'.repeat(20_000),
    });
    expect(text).toHaveLength(8_000);
    expect(text.startsWith('Backend Fresher\nnodejs')).toBe(true);
  });
});
