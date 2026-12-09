import { ConfigService } from '@nestjs/config';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { SwaggerModule } from '@nestjs/swagger';
import { Logger } from 'nestjs-pino';
import { REQUEST_ID_HEADER, requestIdMiddleware } from './common/request-id.js';
import type { Env } from './config/env.schema.js';
import { createOpenApiDocument } from './openapi.js';

export const API_PREFIX = 'api/v1';
export const DOCS_PATH = 'api/docs';

/**
 * HTTP setup shared by `main.ts` and the e2e tests, so tests run the app the
 * way production does. Filters, pipes and the logger's request middleware are
 * registered in `AppModule`; this covers what only the app instance can do.
 */
export function setupApp(app: NestExpressApplication): void {
  // First middleware, ahead of the body parser: every response, including
  // 400/413 from the parser and 404 outside /api/v1, has `x-request-id`.
  app.use(requestIdMiddleware);
  app.useLogger(app.get(Logger));
  app.enableShutdownHooks();

  const config = app.get<ConfigService<Env, true>>(ConfigService);
  // Behind Caddy, req.ip is the client from X-Forwarded-For; the login rate
  // limit keys on it (architecture.md section 7).
  app.set('trust proxy', config.get('TRUST_PROXY_HOPS', { infer: true }));
  // Only the web app, with cookies (api-spec.md section 1.2, NFR-10). The
  // frontend reads the request id and rate limit headers.
  app.enableCors({
    origin: config.get('WEB_ORIGINS', { infer: true }),
    credentials: true,
    exposedHeaders: [
      REQUEST_ID_HEADER,
      'Retry-After',
      'X-RateLimit-Limit',
      'X-RateLimit-Remaining',
      'X-RateLimit-Reset',
    ],
  });

  // Every business route lives under /api/v1; health checks stay at the root
  // for the platform and uptime probes (api-spec.md section 1.1).
  app.setGlobalPrefix(API_PREFIX, { exclude: ['health', 'health/ready'] });

  // JSON bodies over 1 MB answer 413 PAYLOAD_TOO_LARGE (api-spec.md section 1.7).
  app.useBodyParser('json', { limit: '1mb' });

  // Swagger UI at /api/docs, document at /api/docs-json.
  SwaggerModule.setup(DOCS_PATH, app, () => createOpenApiDocument(app));
}
