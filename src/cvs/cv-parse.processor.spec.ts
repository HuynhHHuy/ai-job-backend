import { UnrecoverableError, type Job, type Queue } from 'bullmq';
import { describe, expect, it, vi } from 'vitest';
import { AiProviderError } from '../ai/ai-provider.interface.js';
import type { AiService } from '../ai/ai.service.js';
import type { ApplicationScoreJobData } from '../applications/application-score.processor.js';
import type { StorageService } from '../storage/storage.service.js';
import {
  buildCvEmbeddingText,
  CvParseProcessor,
  type CvParseJobData,
} from './cv-parse.processor.js';
import type { CvsRepository } from './cvs.repository.js';

function makeMinimalPdf(lines: readonly string[] = []): Buffer {
  const ops = lines.map((line, i) => {
    const escaped = line
      .replaceAll('\\', '\\\\')
      .replaceAll('(', '\\(')
      .replaceAll(')', '\\)');
    return i === 0 ? `(${escaped}) Tj` : `T* (${escaped}) Tj`;
  });
  const stream =
    ops.length > 0 ? `BT /F1 12 Tf 16 TL 72 720 Td ${ops.join(' ')} ET` : '';
  const objects = [
    '1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj',
    '2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj',
    '3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >> endobj',
    '4 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj',
    `5 0 obj << /Length ${Buffer.byteLength(stream, 'ascii')} >> stream\n${stream}\nendstream endobj`,
  ];
  let body = '%PDF-1.4\n';
  const offsets: number[] = [0];
  for (const obj of objects) {
    offsets.push(Buffer.byteLength(body, 'ascii'));
    body += `${obj}\n`;
  }
  const xrefPos = Buffer.byteLength(body, 'ascii');
  body += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i <= objects.length; i += 1) {
    body += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  body += `trailer << /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF\n`;
  return Buffer.from(body, 'ascii');
}

const CLAIMED = {
  id: '01955555-5555-7555-8555-555555555502',
  candidateId: '01955555-5555-7555-8555-555555555501',
  fileKey: 'cvs/c1/cv1.pdf',
  fileSha256: 'a'.repeat(64),
};

const LLM_OUTPUT = {
  fullName: 'Nguyen Van An',
  summary: 'Backend Engineer',
  skills: ['nodejs', 'postgresql'],
  experiences: [
    {
      company: 'Acme',
      title: 'Backend Engineer',
      startDate: '2023-01',
      endDate: null,
      description: 'Built APIs',
    },
  ],
  education: [],
  certifications: [],
  languages: ['Vietnamese'],
  totalYearsExperience: 3,
};

function makeHarness(pdfBuffer: Buffer) {
  const cvs = {
    claimForParsing: vi.fn().mockResolvedValue(CLAIMED),
    markParseDone: vi.fn().mockResolvedValue(true),
    markParseFailed: vi.fn().mockResolvedValue(undefined),
    resetToPendingForRetry: vi.fn().mockResolvedValue(undefined),
    resetFailedApplicationsForCv: vi.fn().mockResolvedValue([]),
  };
  const storage = {
    getObject: vi.fn().mockResolvedValue(pdfBuffer),
  };
  const ai = {
    embeddingModel: 'fake-embed-v1@768',
    runStructured: vi.fn().mockResolvedValue({
      data: LLM_OUTPUT,
      model: 'fake-llm-v1',
      cacheHit: false,
    }),
    embed: vi.fn().mockResolvedValue({
      vector: [0.6, 0.8],
      model: 'fake-embed-v1',
      cacheHit: false,
    }),
  };
  const scoreQueue = {
    add: vi.fn().mockResolvedValue(undefined),
  };
  const processor = new CvParseProcessor(
    cvs as unknown as CvsRepository,
    storage as unknown as StorageService,
    ai as unknown as AiService,
    scoreQueue as unknown as Queue<ApplicationScoreJobData>,
  );
  return { processor, cvs, storage, ai, scoreQueue };
}

function makeJob(
  data: CvParseJobData,
  attemptsMade = 0,
  attempts = 3,
): Job<CvParseJobData> {
  return { data, attemptsMade, opts: { attempts } } as unknown as Job<CvParseJobData>;
}

describe('CvParseProcessor (S4-05)', () => {
  it('parses PDF, merges regex contact info, embeds, and marks DONE', async () => {
    const pdf = makeMinimalPdf([
      'Nguyen Van An - Senior Backend Engineer',
      'Email: an@example.vn',
      'Phone: +84 912 345 678',
      'Skills: NodeJS, PostgreSQL, TypeScript, Docker',
    ]);
    const { processor, cvs, ai } = makeHarness(pdf);

    await processor.process(makeJob({ cvId: CLAIMED.id }));

    expect(ai.runStructured).toHaveBeenCalledWith(
      expect.objectContaining({
        task: 'PARSE_CV',
        inputHash: CLAIMED.fileSha256,
        bypassCache: false,
      }),
    );
    expect(cvs.markParseDone).toHaveBeenCalledWith(
      expect.objectContaining({
        id: CLAIMED.id,
        embedding: [0.6, 0.8],
        embeddingModel: 'fake-embed-v1@768',
        parsed: expect.objectContaining({
          fullName: 'Nguyen Van An',
          email: 'an@example.vn',
          phone: '+84 912 345 678',
        }),
      }),
    );
    expect(buildCvEmbeddingText(LLM_OUTPUT)).toContain('nodejs, postgresql');
  });

  it('marks image-only PDF as AI_CV_NO_TEXT without retrying', async () => {
    const { processor, cvs, ai } = makeHarness(makeMinimalPdf());

    await processor.process(makeJob({ cvId: CLAIMED.id }));

    expect(ai.runStructured).not.toHaveBeenCalled();
    expect(cvs.markParseFailed).toHaveBeenCalledWith(
      CLAIMED.id,
      'AI_CV_NO_TEXT',
      expect.any(String),
    );
  });

  it('resets to PENDING and rethrows on retryable error before final attempt, marks FAILED on final attempt', async () => {
    const pdf = makeMinimalPdf([
      'Nguyen Van An - Senior Backend Engineer',
      'Skills: NodeJS, PostgreSQL, TypeScript, Docker, Kubernetes',
    ]);
    const { processor, cvs, ai } = makeHarness(pdf);
    ai.runStructured.mockRejectedValue(
      new AiProviderError('AI_TIMEOUT', 'timeout', true),
    );

    // Attempt 0 of 3 -> reset to PENDING and rethrow
    await expect(
      processor.process(makeJob({ cvId: CLAIMED.id }, 0, 3)),
    ).rejects.toThrow('timeout');
    expect(cvs.resetToPendingForRetry).toHaveBeenCalledWith(CLAIMED.id);
    expect(cvs.markParseFailed).not.toHaveBeenCalled();

    // Final attempt (2 of 3) -> mark FAILED permanently and rethrow so BullMQ moves to failed
    await expect(
      processor.process(makeJob({ cvId: CLAIMED.id }, 2, 3)),
    ).rejects.toThrow('timeout');
    expect(cvs.markParseFailed).toHaveBeenCalledWith(
      CLAIMED.id,
      'AI_FAILED',
      expect.any(String),
    );
  });

  it('marks FAILED immediately and throws UnrecoverableError on non-retryable errors', async () => {
    const pdf = makeMinimalPdf([
      'Nguyen Van An - Senior Backend Engineer',
      'Skills: NodeJS, PostgreSQL, TypeScript, Docker, Kubernetes',
    ]);
    const { processor, cvs, ai } = makeHarness(pdf);
    ai.runStructured.mockRejectedValue(
      new AiProviderError('AI_RATE_LIMITED', 'daily limit', false),
    );

    await expect(
      processor.process(makeJob({ cvId: CLAIMED.id }, 0, 3)),
    ).rejects.toBeInstanceOf(UnrecoverableError);
    expect(cvs.resetToPendingForRetry).not.toHaveBeenCalled();
    expect(cvs.markParseFailed).toHaveBeenCalledWith(
      CLAIMED.id,
      'AI_FAILED',
      expect.any(String),
    );
  });

  it('retries a failed embedding, then keeps the parse without a vector (S6-05)', async () => {
    const pdf = makeMinimalPdf([
      'Nguyen Van An - Senior Backend Engineer',
      'Skills: NodeJS, PostgreSQL, TypeScript, Docker, Kubernetes',
    ]);
    const { processor, cvs, ai } = makeHarness(pdf);
    ai.embed.mockRejectedValue(
      new AiProviderError('AI_TIMEOUT', 'timeout', true),
    );

    await expect(
      processor.process(makeJob({ cvId: CLAIMED.id }, 0, 3)),
    ).rejects.toThrow('timeout');
    expect(cvs.markParseDone).not.toHaveBeenCalled();

    await processor.process(makeJob({ cvId: CLAIMED.id }, 2, 3));
    expect(cvs.markParseFailed).not.toHaveBeenCalled();
    expect(cvs.markParseDone).toHaveBeenCalledWith(
      expect.objectContaining({ embedding: null, embeddingModel: null }),
    );
  });

  it('forwards bypassCache=true to runStructured and embed when force=true', async () => {
    const pdf = makeMinimalPdf([
      'Nguyen Van An - Senior Backend Engineer',
      'Skills: NodeJS, PostgreSQL, TypeScript, Docker, Kubernetes',
    ]);
    const { processor, ai } = makeHarness(pdf);

    await processor.process(makeJob({ cvId: CLAIMED.id, force: true }));
    expect(ai.runStructured).toHaveBeenCalledWith(
      expect.objectContaining({ bypassCache: true }),
    );
    expect(ai.embed).toHaveBeenCalledWith(
      expect.objectContaining({ bypassCache: true }),
    );
  });

  it('skips cleanly when CV cannot be claimed (deleted/hidden/already DONE)', async () => {
    const { processor, cvs, storage } = makeHarness(makeMinimalPdf());
    cvs.claimForParsing.mockResolvedValue(null);

    await processor.process(makeJob({ cvId: CLAIMED.id }));
    expect(storage.getObject).not.toHaveBeenCalled();
  });

  it('auto-enqueues failed applications after CV parse succeeds, and skips if CV was hidden mid-parse', async () => {
    const pdf = makeMinimalPdf([
      'Nguyen Van An - Senior Backend Engineer',
      'Skills: NodeJS, PostgreSQL, TypeScript, Docker, Kubernetes',
    ]);
    const { processor, cvs, scoreQueue } = makeHarness(pdf);
    cvs.resetFailedApplicationsForCv.mockResolvedValue(['app-10', 'app-11']);

    await processor.process(makeJob({ cvId: CLAIMED.id }));
    expect(scoreQueue.add).toHaveBeenCalledTimes(2);
    expect(scoreQueue.add).toHaveBeenCalledWith(
      'score-application',
      { applicationId: 'app-10', force: false },
      expect.any(Object),
    );

    scoreQueue.add.mockClear();
    cvs.resetFailedApplicationsForCv.mockClear();
    cvs.markParseDone.mockResolvedValueOnce(false);
    await processor.process(makeJob({ cvId: CLAIMED.id }));
    expect(cvs.resetFailedApplicationsForCv).not.toHaveBeenCalled();
    expect(scoreQueue.add).not.toHaveBeenCalled();
  });
});
