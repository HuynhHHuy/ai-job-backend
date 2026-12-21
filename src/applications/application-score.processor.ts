import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import { DelayedError, UnrecoverableError, type Job } from 'bullmq';
import { AiProviderError } from '../ai/ai-provider.interface.js';
import { AiService } from '../ai/ai.service.js';
import {
  APPLICATION_MATCH_JSON_SCHEMA,
  APPLICATION_MATCH_PROMPT_VERSION,
  APPLICATION_MATCH_SYSTEM_INSTRUCTION,
  buildApplicationMatchPrompt,
  computeJobContentHash,
  computeMatchInputHash,
  matchLlmOutputSchema,
  type StoredMatchResult,
} from '../ai/prompts/application-match.prompt.js';
import { parsedCvSchema } from '../cvs/cv.schemas.js';
import { QUEUE_NAMES } from '../queue/queue.constants.js';
import { ApplicationsRepository } from './applications.repository.js';

export interface ApplicationScoreJobData {
  applicationId: string;
  force?: boolean;
  /** Epoch ms when the job first started waiting for CV parsing to finish. */
  waitStartedAt?: number;
}

/** Delay between checks while waiting for CV parsing to finish (S5-02). */
export const CV_WAIT_DELAY_MS = 10_000;
/** Max total time to wait for CV parsing before failing with AI_CV_NOT_PARSED (15 min). */
export const CV_WAIT_MAX_MS = 15 * 60 * 1_000;

const CV_NOT_PARSED_MESSAGE_VI =
  'Không thể chấm điểm vì CV chưa được phân tích thành công.';
const CV_WAIT_TIMEOUT_MESSAGE_VI =
  'CV chưa hoàn tất phân tích sau 15 phút. Bạn có thể bấm Chấm lại sau khi CV sẵn sàng.';
const GENERIC_SCORE_ERROR_VI =
  'Không thể chấm điểm đơn ứng tuyển lúc này. Bạn có thể thử chấm lại.';

/**
 * BullMQ worker processor for `application-score` (S5-02, AI-02, ADR-013).
 * Waits for CV parsing via `moveToDelayed` (up to 15 min), runs anonymized
 * CV-JD matching via `AiService`, and stores `match_score` + `match_result`.
 */
@Processor(QUEUE_NAMES.APPLICATION_SCORE)
export class ApplicationScoreProcessor extends WorkerHost {
  private readonly logger = new Logger(ApplicationScoreProcessor.name);

  constructor(
    private readonly applications: ApplicationsRepository,
    private readonly ai: AiService,
  ) {
    super();
  }

  async process(
    job: Job<ApplicationScoreJobData>,
    token?: string,
  ): Promise<void> {
    const claimed = await this.applications.claimForScoring(
      job.data.applicationId,
    );
    if (!claimed) {
      this.logger.debug(
        { applicationId: job.data.applicationId },
        'Skipping application-score: application missing or not PENDING',
      );
      return;
    }

    // Wait for CV parsing if still in flight (moveToDelayed, max 15 min)
    if (claimed.cv.aiStatus === 'PENDING' || claimed.cv.aiStatus === 'PROCESSING') {
      const waitStartedAt = job.data.waitStartedAt ?? Date.now();
      const elapsed = Date.now() - waitStartedAt;
      if (elapsed >= CV_WAIT_MAX_MS) {
        await this.applications.markScoreFailed(
          claimed.id,
          'AI_CV_NOT_PARSED',
          CV_WAIT_TIMEOUT_MESSAGE_VI,
        );
        throw new UnrecoverableError('CV parse wait timed out after 15 minutes');
      }

      await this.applications.resetToPendingForRetry(claimed.id);
      if (job.data.waitStartedAt === undefined) {
        await job.updateData({ ...job.data, waitStartedAt });
      }
      await job.moveToDelayed(Date.now() + CV_WAIT_DELAY_MS, token);
      throw new DelayedError();
    }

    if (claimed.cv.aiStatus !== 'DONE' || !claimed.cv.parsed) {
      await this.applications.markScoreFailed(
        claimed.id,
        'AI_CV_NOT_PARSED',
        CV_NOT_PARSED_MESSAGE_VI,
      );
      throw new UnrecoverableError('CV is not parsed');
    }

    const parsedCv = parsedCvSchema.safeParse(claimed.cv.parsed);
    if (!parsedCv.success) {
      await this.applications.markScoreFailed(
        claimed.id,
        'AI_CV_NOT_PARSED',
        CV_NOT_PARSED_MESSAGE_VI,
      );
      throw new UnrecoverableError('Stored CV parsed payload is invalid');
    }

    try {
      const jobContentHash = computeJobContentHash(claimed.job);
      const inputHash = computeMatchInputHash(parsedCv.data, claimed.job);
      const { data: match } = await this.ai.runStructured({
        task: 'MATCH',
        prompt: buildApplicationMatchPrompt({
          cv: parsedCv.data,
          job: claimed.job,
        }),
        systemInstruction: APPLICATION_MATCH_SYSTEM_INSTRUCTION,
        schema: matchLlmOutputSchema,
        responseJsonSchema: APPLICATION_MATCH_JSON_SCHEMA,
        promptVersion: APPLICATION_MATCH_PROMPT_VERSION,
        inputHash,
        userId: claimed.candidateId,
        // api-spec.md 3.7 (AI-02 AC3): unchanged CV + JD serves from ai_cache even on rescore.
        bypassCache: false,
      });

      const storedResult: StoredMatchResult = {
        subScores: match.subScores,
        strengths: match.strengths,
        gaps: match.gaps,
        matchedSkills: match.matchedSkills,
        missingRequiredSkills: match.missingRequiredSkills,
        missingNiceToHaveSkills: match.missingNiceToHaveSkills,
        summary: match.summary,
        promptVersion: APPLICATION_MATCH_PROMPT_VERSION,
        jobContentHash,
      };

      await this.applications.markScoreDone({
        id: claimed.id,
        score: match.score,
        matchResult: storedResult,
      });
    } catch (error) {
      const maxAttempts = job.opts?.attempts ?? 1;
      const isFinalAttempt = job.attemptsMade + 1 >= maxAttempts;
      const isRetryable =
        !(error instanceof AiProviderError) || error.retryable;

      if (isRetryable && !isFinalAttempt) {
        await this.applications.resetToPendingForRetry(claimed.id);
        throw error;
      }

      this.logger.warn(
        { err: error, applicationId: claimed.id, attemptsMade: job.attemptsMade },
        'Application scoring failed permanently',
      );
      await this.applications.markScoreFailed(
        claimed.id,
        'AI_FAILED',
        GENERIC_SCORE_ERROR_VI,
      );
      if (!isRetryable) {
        throw new UnrecoverableError(
          error instanceof Error ? error.message : String(error),
        );
      }
      throw error;
    }
  }
}
