/** Presigned download URL lifetime in seconds: 15 minutes (CV-01 AC3, NFR-11). */
export const DEFAULT_DOWNLOAD_URL_TTL_SECONDS = 15 * 60;

export interface PutObjectParams {
  key: string;
  body: Buffer;
  contentType: string;
}

export interface DownloadUrlParams {
  key: string;
  fileName: string;
  expiresInSeconds?: number;
}

/**
 * Object storage abstraction over S3 API (ADR-008): RustFS locally and
 * Cloudflare R2 in production share the same implementation.
 */
export abstract class StorageService {
  abstract putObject(params: PutObjectParams): Promise<void>;
  abstract getObject(key: string): Promise<Buffer>;
  abstract deleteObject(key: string): Promise<void>;
  abstract getDownloadUrl(params: DownloadUrlParams): Promise<string>;
  /** Verifies bucket reachability and credentials for `/health/ready` (NFR-12). */
  abstract ping(): Promise<void>;
}
