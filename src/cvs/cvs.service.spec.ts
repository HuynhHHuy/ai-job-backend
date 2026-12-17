import type { StorageService } from '../storage/storage.service.js';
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
    createWithinLimit: ReturnType<typeof vi.fn>;
    setDefault: ReturnType<typeof vi.fn>;
  };
  let storage: {
    putObject: ReturnType<typeof vi.fn>;
    deleteObject: ReturnType<typeof vi.fn>;
  };
  let service: CvsService;

  beforeEach(() => {
    repo = {
      countActive: vi.fn().mockResolvedValue(0),
      createWithinLimit: vi.fn().mockResolvedValue(ROW),
      setDefault: vi.fn().mockResolvedValue(ROW),
    };
    storage = {
      putObject: vi.fn().mockResolvedValue(undefined),
      deleteObject: vi.fn().mockResolvedValue(undefined),
    };
    service = new CvsService(
      repo as unknown as CvsRepository,
      storage as unknown as StorageService,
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
});
