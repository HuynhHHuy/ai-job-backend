import { InjectQueue, Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import { UnrecoverableError, type Job, type Queue } from 'bullmq';
import { AiProviderError } from '../ai/ai-provider.interface.js';
import { AiService } from '../ai/ai.service.js';
import {
  buildCvParsePrompt,
  CV_PARSE_JSON_SCHEMA,
  CV_PARSE_PROMPT_VERSION,
  CV_PARSE_SYSTEM_INSTRUCTION,
  cvParseLlmOutputSchema,
  type CvParseLlmOutput,
} from '../ai/prompts/cv-parse.prompt.js';
import type { ApplicationScoreJobData } from '../applications/application-score.processor.js';
import { buildJobId, QUEUE_NAMES } from '../queue/queue.constants.js';
import { StorageService } from '../storage/storage.service.js';
import type { ParsedCv } from './cv.schemas.js';
import { CvsRepository } from './cvs.repository.js';
import { extractPdfText } from './pdf-text.extractor.js';

export interface CvParseJobData {
  cvId: string;
  force?: boolean;
}

const GENERIC_PARSE_ERROR_VI =
  'Không thể phân tích CV lúc này. Bạn có thể thử phân tích lại.';

function isRetryableError(error: unknown): boolean {
  return !(error instanceof AiProviderError) || error.retryable;
}

function isFinalAttempt(job: Job): boolean {
  return job.attemptsMade + 1 >= (job.opts?.attempts ?? 1);
}

/** Builds PII-free embedding text from parsed CV fields (erd.md section 5). */
export function buildCvEmbeddingText(parsed: CvParseLlmOutput): string {
  const parts: string[] = [];
  if (parsed.summary) {
    parts.push(parsed.summary);
  }
  if (parsed.skills.length > 0) {
    parts.push(`Skills: ${parsed.skills.join(', ')}`);
  }
  for (const exp of parsed.experiences) {
    const line = [exp.title, exp.company, exp.description]
      .filter(Boolean)
      .join(' - ');
    if (line) {
      parts.push(line);
    }
  }
  return parts.join('\n').trim() || 'Resume';
}

/**
 * BullMQ worker processor for `cv-parse` (S4-05, AI-01, ADR-013).
 * Downloads PDF, extracts text + regex contacts, calls AiService for structured
 * parsing + embedding, and updates `cvs` atomically.
 */
@Processor(QUEUE_NAMES.CV_PARSE)
export class CvParseProcessor extends WorkerHost {
  private readonly logger = new Logger(CvParseProcessor.name);

  constructor(
    private readonly cvs: CvsRepository,
    private readonly storage: StorageService,
    private readonly ai: AiService,
    @InjectQueue(QUEUE_NAMES.APPLICATION_SCORE)
    private readonly scoreQueue: Queue<ApplicationScoreJobData>,
  ) {
    super();
  }

  async process(job: Job<CvParseJobData>): Promise<void> {
    const claimed = await this.cvs.claimForParsing(job.data.cvId);
    if (!claimed) {
      this.logger.debug(
        { cvId: job.data.cvId },
        'Skipping cv-parse: CV missing, hidden, or not PENDING',
      );
      return;
    }

    try {
      const buffer = await this.storage.getObject(claimed.fileKey);
      const extracted = await extractPdfText(buffer);
      if (!extracted.ok) {
        await this.cvs.markParseFailed(
          claimed.id,
          extracted.code,
          extracted.message,
        );
        return;
      }

      const { data: llmParsed } = await this.ai.runStructured({
        task: 'PARSE_CV',
        prompt: buildCvParsePrompt(extracted.text),
        systemInstruction: CV_PARSE_SYSTEM_INSTRUCTION,
        schema: cvParseLlmOutputSchema,
        responseJsonSchema: CV_PARSE_JSON_SCHEMA,
        promptVersion: CV_PARSE_PROMPT_VERSION,
        inputHash: claimed.fileSha256,
        userId: claimed.candidateId,
        bypassCache: Boolean(job.data.force),
      });

      const mergedParsed: ParsedCv = {
        ...llmParsed,
        email: extracted.contact.email,
        phone: extracted.contact.phone,
      };

      const embedding = await this.embedOrGiveUp(job, claimed, llmParsed);

      const updated = await this.cvs.markParseDone({
        id: claimed.id,
        rawText: extracted.text,
        parsed: mergedParsed,
        embedding,
        embeddingModel: embedding && this.ai.embeddingModel,
      });
      if (!updated) {
        return;
      }

      // AI-01 AC4: auto-rescore applications that previously failed with AI_CV_NOT_PARSED
      try {
        const appIds = await this.cvs.resetFailedApplicationsForCv(claimed.id);
        for (const applicationId of appIds) {
          const jobId = buildJobId(
            'score',
            applicationId,
            'cv',
            String(Date.now()),
          );
          try {
            await this.scoreQueue.add(
              'score-application',
              { applicationId, force: false },
              { jobId },
            );
          } catch (enqueueErr) {
            this.logger.warn(
              { err: enqueueErr, applicationId, cvId: claimed.id },
              'Failed to auto-enqueue application-score after CV parse',
            );
          }
        }
      } catch (rescoreErr) {
        this.logger.warn(
          { err: rescoreErr, cvId: claimed.id },
          'Failed to reset AI_CV_NOT_PARSED applications after CV parse',
        );
      }
    } catch (error) {
      const isRetryable = isRetryableError(error);
      if (isRetryable && !isFinalAttempt(job)) {
        await this.cvs.resetToPendingForRetry(claimed.id);
        throw error;
      }

      this.logger.warn(
        { err: error, cvId: claimed.id, attemptsMade: job.attemptsMade },
        'CV parse failed permanently',
      );
      await this.cvs.markParseFailed(
        claimed.id,
        'AI_FAILED',
        GENERIC_PARSE_ERROR_VI,
      );
      if (!isRetryable) {
        throw new UnrecoverableError(
          error instanceof Error ? error.message : String(error),
        );
      }
      throw error;
    }
  }
  /**
   * Embeds the parsed CV (S6-05, AI-03 AC3). Retries like the parse itself, but
   * once retries are used up the parse is kept without a vector: scoring needs
   * only `parsed`, and matching jobs answers CV_NOT_PARSED without a vector.
   */
  private async embedOrGiveUp(
    job: Job<CvParseJobData>,
    cv: { id: string; candidateId: string },
    parsed: CvParseLlmOutput,
  ): Promise<number[] | null> {
    try {
      const { vector } = await this.ai.embed({
        text: buildCvEmbeddingText(parsed),
        userId: cv.candidateId,
        bypassCache: Boolean(job.data.force),
      });
      return vector;
    } catch (error) {
      if (isRetryableError(error) && !isFinalAttempt(job)) {
        throw error;
      }
      this.logger.warn(
        { err: error, cvId: cv.id },
        'CV stored without embedding',
      );
      return null;
    }
  }
}
