import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadBucketCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import type { ConfigService } from '@nestjs/config';
import type { Env } from '../config/env.schema.js';
import {
  buildAttachmentDisposition,
  S3StorageService,
} from './s3-storage.service.js';

function makeConfig(overrides: Partial<Env> = {}): ConfigService<Env, true> {
  const values: Partial<Env> = {
    S3_ENDPOINT: 'http://localhost:9000',
    S3_REGION: 'us-east-1',
    S3_BUCKET: 'ai-job-cvs',
    S3_ACCESS_KEY_ID: 'rustfsadmin',
    S3_SECRET_ACCESS_KEY: 'rustfsadmin',
    S3_FORCE_PATH_STYLE: true,
    ...overrides,
  };
  return {
    get: vi.fn((key: keyof Env) => values[key]),
  } as unknown as ConfigService<Env, true>;
}

describe('buildAttachmentDisposition', () => {
  it('sanitizes control chars and quotes and encodes UTF-8 Vietnamese filenames (RFC 5987)', () => {
    const header = buildAttachmentDisposition(
      'CV Nguyễn Văn A\x00\t\r\n"test".pdf',
    );
    expect(header).not.toMatch(/\p{Cc}/u);
    expect(header).toContain('attachment; filename="CV Nguy_n V_n Atest.pdf"');
    expect(header).toContain("filename*=UTF-8''CV%20Nguy%E1%BB%85n");
  });

  it('falls back to download.pdf when filename is blank', () => {
    expect(buildAttachmentDisposition('  \r\n  ')).toBe(
      'attachment; filename="download.pdf"; filename*=UTF-8\'\'download.pdf',
    );
  });
});

describe('S3StorageService', () => {
  const send = vi.fn();
  const destroy = vi.fn();
  let service: S3StorageService;

  beforeEach(() => {
    send.mockReset();
    destroy.mockReset();
    service = new S3StorageService(makeConfig(), {
      send,
      destroy,
    } as unknown as S3Client);
  });

  it('puts, gets, deletes objects, and pings the configured bucket', async () => {
    const body = Buffer.from('%PDF-1.7');
    await service.putObject({
      key: 'cvs/u1/cv1.pdf',
      body,
      contentType: 'application/pdf',
    });
    expect(send.mock.calls[0][0]).toBeInstanceOf(PutObjectCommand);
    expect(send.mock.calls[0][0].input).toEqual({
      Bucket: 'ai-job-cvs',
      Key: 'cvs/u1/cv1.pdf',
      Body: body,
      ContentType: 'application/pdf',
    });

    send.mockResolvedValueOnce({
      Body: {
        transformToByteArray: () => Promise.resolve(new Uint8Array(body)),
      },
    });
    const downloaded = await service.getObject('cvs/u1/cv1.pdf');
    expect(send.mock.calls[1][0]).toBeInstanceOf(GetObjectCommand);
    expect(downloaded.equals(body)).toBe(true);

    await service.deleteObject('cvs/u1/cv1.pdf');
    expect(send.mock.calls[2][0]).toBeInstanceOf(DeleteObjectCommand);

    await service.ping();
    expect(send.mock.calls[3][0]).toBeInstanceOf(HeadBucketCommand);
    expect(send.mock.calls[3][0].input).toEqual({ Bucket: 'ai-job-cvs' });
    expect(send.mock.calls[3][1]?.abortSignal).toBeInstanceOf(AbortSignal);

    service.onModuleDestroy();
    expect(destroy).toHaveBeenCalledOnce();
  });

  it('generates a presigned S3 download URL with 15-minute expiry and Content-Disposition (CV-01 AC3)', async () => {
    const realClientService = new S3StorageService(makeConfig());
    try {
      const url = await realClientService.getDownloadUrl({
        key: 'cvs/u1/cv1.pdf',
        fileName: 'CV_Minh.pdf',
      });
      const parsed = new URL(url);
      expect(parsed.origin).toBe('http://localhost:9000');
      expect(parsed.pathname).toBe('/ai-job-cvs/cvs/u1/cv1.pdf');
      expect(parsed.searchParams.get('X-Amz-Expires')).toBe('900');
      expect(parsed.searchParams.get('response-content-disposition')).toContain(
        'CV_Minh.pdf',
      );
      expect(parsed.searchParams.get('X-Amz-Signature')).toBeTruthy();
    } finally {
      realClientService.onModuleDestroy();
    }
  });
});
