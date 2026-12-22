import { Processor, WorkerHost } from '@nestjs/bullmq';
import { UnrecoverableError, type Job } from 'bullmq';
import { AiProviderError } from '../ai/ai-provider.interface.js';
import { AiService } from '../ai/ai.service.js';
import { computeJobContentHash } from '../ai/prompts/application-match.prompt.js';
import { QUEUE_NAMES } from '../queue/queue.constants.js';
import { JobsRepository } from './jobs.repository.js';

export interface JobEmbedJobData {
  jobId: string;
}

/**
 * `gemini-embedding-001` reads 2,048 tokens. The description comes last, so
 * only its tail is lost.
 */
const MAX_EMBED_CHARS = 8_000;

/** Text to embed, most important first (erd.md section 5). */
export function buildJobEmbeddingText(job: {
  title: string;
  requiredSkills: string[];
  niceToHaveSkills: string[];
  requirements: string;
  description: string;
}): string {
  return [
    job.title,
    job.requiredSkills.join(', '),
    job.niceToHaveSkills.join(', '),
    job.requirements,
    job.description,
  ]
    .filter(Boolean)
    .join('\n')
    .slice(0, MAX_EMBED_CHARS);
}

/** Embeds an OPEN job for semantic search (S6-04, AI-03 AC1). */
@Processor(QUEUE_NAMES.JOB_EMBED)
export class JobEmbedProcessor extends WorkerHost {
  constructor(
    private readonly jobs: JobsRepository,
    private readonly ai: AiService,
  ) {
    super();
  }

  async process(job: Job<JobEmbedJobData>): Promise<void> {
    const row = await this.jobs.findOpenForEmbedding(job.data.jobId);
    if (!row) {
      return;
    }
    const hash = computeJobContentHash(row);
    const model = this.ai.embeddingModel;
    if (row.embeddingHash === hash && row.embeddingModel === model) {
      return;
    }

    let vector: number[];
    try {
      ({ vector } = await this.ai.embed({ text: buildJobEmbeddingText(row) }));
    } catch (error) {
      if (error instanceof AiProviderError && !error.retryable) {
        throw new UnrecoverableError(error.message);
      }
      throw error;
    }

    const saved = await this.jobs.saveEmbedding({
      id: row.id,
      expectedUpdatedAt: row.updatedAt,
      vector,
      model,
      hash,
    });
    if (!saved) {
      // Edited meanwhile: retry on the new content instead of storing a stale vector.
      throw new Error(`Job ${row.id} changed while it was being embedded`);
    }
  }
}
