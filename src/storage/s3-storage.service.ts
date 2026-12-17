import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadBucketCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import {
  Inject,
  Injectable,
  Optional,
  type OnModuleDestroy,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../config/env.schema.js';
import {
  DEFAULT_DOWNLOAD_URL_TTL_SECONDS,
  StorageService,
  type DownloadUrlParams,
  type PutObjectParams,
} from './storage.service.js';

/**
 * Builds a safe `Content-Disposition: attachment` header value with an ASCII
 * fallback and RFC 5987 UTF-8 filename (prevents header injection on CR/LF/quotes).
 */
export function buildAttachmentDisposition(fileName: string): string {
  const cleaned =
    fileName.replace(/[\p{Cc}"\\]/gu, '').trim() || 'download.pdf';
  const ascii = cleaned.replace(/[^\x20-\x7e]/g, '_') || 'download.pdf';
  const encoded = encodeURIComponent(cleaned).replace(
    /[!'()*]/g,
    (ch) => `%${ch.charCodeAt(0).toString(16).toUpperCase()}`,
  );
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encoded}`;
}

export const S3_CLIENT = Symbol('S3_CLIENT');

@Injectable()
export class S3StorageService
  extends StorageService
  implements OnModuleDestroy
{
  private readonly client: S3Client;
  private readonly bucket: string;

  constructor(
    config: ConfigService<Env, true>,
    @Optional() @Inject(S3_CLIENT) client?: S3Client,
  ) {
    super();
    this.bucket = config.get('S3_BUCKET', { infer: true });
    this.client =
      client ??
      new S3Client({
        endpoint: config.get('S3_ENDPOINT', { infer: true }),
        region: config.get('S3_REGION', { infer: true }),
        forcePathStyle: config.get('S3_FORCE_PATH_STYLE', { infer: true }),
        credentials: {
          accessKeyId: config.get('S3_ACCESS_KEY_ID', { infer: true }),
          secretAccessKey: config.get('S3_SECRET_ACCESS_KEY', { infer: true }),
        },
      });
  }

  async putObject({ key, body, contentType }: PutObjectParams): Promise<void> {
    await this.client.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: key,
        Body: body,
        ContentType: contentType,
      }),
    );
  }

  async getObject(key: string): Promise<Buffer> {
    const res = await this.client.send(
      new GetObjectCommand({ Bucket: this.bucket, Key: key }),
    );
    if (!res.Body) {
      throw new Error(`Empty object body for key: ${key}`);
    }
    return Buffer.from(await res.Body.transformToByteArray());
  }

  async deleteObject(key: string): Promise<void> {
    await this.client.send(
      new DeleteObjectCommand({ Bucket: this.bucket, Key: key }),
    );
  }

  getDownloadUrl({
    key,
    fileName,
    expiresInSeconds = DEFAULT_DOWNLOAD_URL_TTL_SECONDS,
  }: DownloadUrlParams): Promise<string> {
    return getSignedUrl(
      this.client,
      new GetObjectCommand({
        Bucket: this.bucket,
        Key: key,
        ResponseContentDisposition: buildAttachmentDisposition(fileName),
      }),
      { expiresIn: expiresInSeconds },
    );
  }

  async ping(): Promise<void> {
    await this.client.send(new HeadBucketCommand({ Bucket: this.bucket }), {
      abortSignal: AbortSignal.timeout(1000),
    });
  }

  onModuleDestroy(): void {
    this.client.destroy();
  }
}
