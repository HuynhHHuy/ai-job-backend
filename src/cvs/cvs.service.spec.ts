import type { Queue } from 'bullmq';
import type { Redis } from 'ioredis';
import type { StorageService } from '../storage/storage.service.js';
import type { CvParseJobData } from './cv-parse.processor.js';
import { MAX_CV_BYTES, type CvRow } from './cv.schemas.js';
import type { CvsRepository } from './cvs.repository.js';
import {
  CvsService,
  isPdfMagicBytes,
  newUuidV7,
  sanitizeCvFileName,
} from './cvs.service.js';

const NOW = new Date('2026-12-18T00:00:00.000Z');
const CANDIDATE_ID = '01955555-5555-7555-8555-555555555501';
const CV_ID = '01955555-5555-7555-8555-555555555502';
const PDF_BUF = Buffer.from('%PDF-1.7\nhello');

const ROW: CvRow = {
  id: CV_ID,
  fileName: 'CV_Minh.pdf',
  fileSize: PDF_BUF.length,
  isDefault: true,
  aiStatus: 'PENDING',
  aiError: null,
  aiErrorCode: null,
  createdAt: NOW,
  aiUpdatedAt: null,
};

describe('CV helpers', () => {
  it('detects %PDF- magic bytes and rejects disguised files (CV-01 AC1)', () => {
    expect(isPdfMagicBytes(PDF_BUF)).toBe(true);
    expect(isPdfMagicBytes(Buffer.from('PNG fake pdf'))).toBe(false);
    expect(isPdfMagicBytes(Buffer.from('%PDF'))).toBe(false);
  });

  it('sanitizes path traversal and control characters in filename', () => {
    expect(sanitizeCvFileName('../../etc/passwd\x00\n')).toBe('passwd');
    expect(sanitizeCvFileName('C:\\Users\\Minh\\CV.pdf')).toBe('CV.pdf');
    expect(sanitizeCvFileName('   ')).toBe('cv.pdf');
  });

  it('generates RFC 9562 UUID v7', () => {
    expect(newUuidV7()).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
    );
  });
});

describe('CvsService', () => {
  let repo: {
    countActive: ReturnType<typeof vi.fn>;
    findActiveByCandidate: ReturnType<typeof vi.fn>;
    findDetailForCandidate: ReturnType<typeof vi.fn>;
    findFileForCandidate: ReturnType<typeof vi.fn>;
    createWithinLimit: ReturnType<typeof vi.fn>;
    setDefault: ReturnType<typeof vi.fn>;
    deleteOrHide: ReturnType<typeof vi.fn>;
    resetForReparse: ReturnType<typeof vi.fn>;
  };
  let storage: {
    putObject: ReturnType<typeof vi.fn>;
    deleteObject: ReturnType<typeof vi.fn>;
    getDownloadUrl: ReturnType<typeof vi.fn>;
  };
  let queue: { add: ReturnType<typeof vi.fn> };
  let redis: {
    incr: ReturnType<typeof vi.fn>;
    decr: ReturnType<typeof vi.fn>;
    expire: ReturnType<typeof vi.fn>;
  };
  let service: CvsService;

  beforeEach(() => {
    repo = {
      countActive: vi.fn().mockResolvedValue(0),
      findActiveByCandidate: vi.fn().mockResolvedValue([ROW]),
      findDetailForCandidate: vi
        .fn()
        .mockResolvedValue({ ...ROW, parsed: null }),
      findFileForCandidate: vi.fn().mockResolvedValue({
        id: CV_ID,
        fileKey: `cvs/${CANDIDATE_ID}/${CV_ID}.pdf`,
        fileName: 'CV_Minh.pdf',
      }),
      createWithinLimit: vi.fn().mockResolvedValue(ROW),
      setDefault: vi.fn().mockResolvedValue(ROW),
      deleteOrHide: vi.fn().mockResolvedValue({
        deletedFileKey: `cvs/${CANDIDATE_ID}/${CV_ID}.pdf`,
      }),
      resetForReparse: vi.fn().mockResolvedValue(true),
    };
    storage = {
      putObject: vi.fn().mockResolvedValue(undefined),
      deleteObject: vi.fn().mockResolvedValue(undefined),
      getDownloadUrl: vi.fn().mockResolvedValue('http://localhost:9000/signed'),
    };
    queue = { add: vi.fn().mockResolvedValue(undefined) };
    redis = {
      incr: vi.fn().mockResolvedValue(1),
      decr: vi.fn().mockResolvedValue(0),
      expire: vi.fn().mockResolvedValue(1),
    };
    service = new CvsService(
      repo as unknown as CvsRepository,
      storage as unknown as StorageService,
      queue as unknown as Queue<CvParseJobData>,
      redis as unknown as Redis,
    );
  });

  describe('uploadCv (CV-01)', () => {
    it('rejects missing file, > 5 MB file, and non-PDF magic bytes', async () => {
      await expect(
        service.uploadCv(CANDIDATE_ID, undefined),
      ).rejects.toMatchObject({ status: 400, code: 'VALIDATION_ERROR' });

      await expect(
        service.uploadCv(CANDIDATE_ID, {
          originalname: 'big.pdf',
          size: MAX_CV_BYTES + 1,
          buffer: PDF_BUF,
        }),
      ).rejects.toMatchObject({ status: 413, code: 'FILE_TOO_LARGE' });

      await expect(
        service.uploadCv(CANDIDATE_ID, {
          originalname: 'fake.pdf',
          size: 12,
          buffer: Buffer.from('not a pdf!!!'),
        }),
      ).rejects.toMatchObject({ status: 400, code: 'INVALID_FILE_TYPE' });

      expect(storage.putObject).not.toHaveBeenCalled();
    });

    it('rejects before uploading to S3 when candidate already has 5 CVs (CV-01 AC2)', async () => {
      repo.countActive.mockResolvedValue(5);

      await expect(
        service.uploadCv(CANDIDATE_ID, {
          originalname: 'CV.pdf',
          size: PDF_BUF.length,
          buffer: PDF_BUF,
        }),
      ).rejects.toMatchObject({ status: 422, code: 'CV_LIMIT_REACHED' });

      expect(storage.putObject).not.toHaveBeenCalled();
    });

    it('uploads to S3, creates CV row, and never exposes fileKey', async () => {
      const res = await service.uploadCv(CANDIDATE_ID, {
        originalname: 'CV_Minh.pdf',
        size: PDF_BUF.length,
        buffer: PDF_BUF,
      });

      expect(storage.putObject).toHaveBeenCalledWith({
        key: expect.stringMatching(
          new RegExp(`^cvs/${CANDIDATE_ID}/.+\\.pdf$`),
        ),
        body: PDF_BUF,
        contentType: 'application/pdf',
      });
      expect(repo.createWithinLimit).toHaveBeenCalledWith(
        expect.objectContaining({
          candidateId: CANDIDATE_ID,
          fileName: 'CV_Minh.pdf',
          fileSize: PDF_BUF.length,
          fileSha256: expect.stringMatching(/^[0-9a-f]{64}$/),
        }),
      );
      expect(res).toMatchObject({
        id: CV_ID,
        fileName: 'CV_Minh.pdf',
        isDefault: true,
        aiStatus: 'PENDING',
        aiError: null,
        canReparse: false,
      });
      expect(res).not.toHaveProperty('fileKey');
    });

    it('cleans up uploaded S3 object once if concurrent upload hits the 5-CV limit', async () => {
      repo.createWithinLimit.mockResolvedValue(null);

      await expect(
        service.uploadCv(CANDIDATE_ID, {
          originalname: 'CV.pdf',
          size: PDF_BUF.length,
          buffer: PDF_BUF,
        }),
      ).rejects.toMatchObject({ status: 422, code: 'CV_LIMIT_REACHED' });

      expect(storage.deleteObject).toHaveBeenCalledOnce();
    });
  });

  describe('setDefaultCv (CV-01 AC2)', () => {
    it('returns updated summary or 404 CV_NOT_FOUND', async () => {
      const ok = await service.setDefaultCv(CANDIDATE_ID, CV_ID);
      expect(ok.isDefault).toBe(true);

      repo.setDefault.mockResolvedValue(null);
      await expect(
        service.setDefaultCv(CANDIDATE_ID, CV_ID),
      ).rejects.toMatchObject({ status: 404, code: 'CV_NOT_FOUND' });
    });
  });

  describe('list, detail, download-url, delete (CV-02)', () => {
    it('lists active CVs and returns CV detail (parsed null before DONE)', async () => {
      const list = await service.listMyCvs(CANDIDATE_ID);
      expect(list.data).toHaveLength(1);
      expect(list.data[0].id).toBe(CV_ID);

      const detail = await service.getMyCv(CANDIDATE_ID, CV_ID);
      expect(detail.parsed).toBeNull();

      repo.findDetailForCandidate.mockResolvedValue(null);
      await expect(service.getMyCv(CANDIDATE_ID, CV_ID)).rejects.toMatchObject({
        status: 404,
        code: 'CV_NOT_FOUND',
      });
    });

    it('returns presigned download URL or 404 CV_NOT_FOUND', async () => {
      const res = await service.getDownloadUrl(CANDIDATE_ID, CV_ID);
      expect(res.url).toBe('http://localhost:9000/signed');
      expect(res.expiresAt).toBeTruthy();

      repo.findFileForCandidate.mockResolvedValue(null);
      await expect(
        service.getDownloadUrl(CANDIDATE_ID, CV_ID),
      ).rejects.toMatchObject({ status: 404, code: 'CV_NOT_FOUND' });
    });

    it('deletes S3 object only when CV is hard-deleted, keeps it when hidden', async () => {
      await service.deleteMyCv(CANDIDATE_ID, CV_ID);
      expect(storage.deleteObject).toHaveBeenCalledOnce();

      storage.deleteObject.mockClear();
      repo.deleteOrHide.mockResolvedValue({ deletedFileKey: null });
      await service.deleteMyCv(CANDIDATE_ID, CV_ID);
      expect(storage.deleteObject).not.toHaveBeenCalled();

      repo.deleteOrHide.mockResolvedValue(null);
      await expect(
        service.deleteMyCv(CANDIDATE_ID, CV_ID),
      ).rejects.toMatchObject({ status: 404, code: 'CV_NOT_FOUND' });
    });

    it('enforces reparse rules (FAILED & not AI_CV_NO_TEXT, 3/day cap) and enqueues force job', async () => {
      // Not FAILED -> 422
      repo.findDetailForCandidate.mockResolvedValueOnce({
        ...ROW,
        aiStatus: 'DONE',
        parsed: null,
      });
      await expect(
        service.reparseCv(CANDIDATE_ID, CV_ID),
      ).rejects.toMatchObject({ status: 422, code: 'CV_NOT_REPARSABLE' });

      // FAILED with AI_CV_NO_TEXT -> 422 (does not increment counter)
      repo.findDetailForCandidate.mockResolvedValueOnce({
        ...ROW,
        aiStatus: 'FAILED',
        aiErrorCode: 'AI_CV_NO_TEXT',
        parsed: null,
      });
      await expect(
        service.reparseCv(CANDIDATE_ID, CV_ID),
      ).rejects.toMatchObject({ status: 422, code: 'CV_NOT_REPARSABLE' });
      expect(redis.incr).not.toHaveBeenCalled();

      // Happy path -> 202 PENDING + enqueues force=true
      repo.findDetailForCandidate.mockResolvedValueOnce({
        ...ROW,
        aiStatus: 'FAILED',
        aiErrorCode: 'AI_FAILED',
        parsed: null,
      });
      const res = await service.reparseCv(CANDIDATE_ID, CV_ID);
      expect(res).toEqual({ id: CV_ID, aiStatus: 'PENDING' });
      expect(queue.add).toHaveBeenCalledWith(
        'parse-cv',
        { cvId: CV_ID, force: true },
        expect.objectContaining({ jobId: expect.stringContaining(CV_ID) }),
      );

      // 4th attempt today -> 429 REPARSE_LIMIT_REACHED
      repo.findDetailForCandidate.mockResolvedValueOnce({
        ...ROW,
        aiStatus: 'FAILED',
        aiErrorCode: 'AI_FAILED',
        parsed: null,
      });
      redis.incr.mockResolvedValueOnce(4);
      await expect(
        service.reparseCv(CANDIDATE_ID, CV_ID),
      ).rejects.toMatchObject({ status: 429, code: 'REPARSE_LIMIT_REACHED' });
    });
  });
});
