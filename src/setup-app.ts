import type { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { Logger } from 'nestjs-pino';
import { requestIdMiddleware } from './common/request-id.js';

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

  // Every business route lives under /api/v1; health checks stay at the root
  // for the platform and uptime probes (api-spec.md section 1.1).
  app.setGlobalPrefix(API_PREFIX, { exclude: ['health', 'health/ready'] });

  // JSON bodies over 1 MB answer 413 PAYLOAD_TOO_LARGE (api-spec.md section 1.7).
  app.useBodyParser('json', { limit: '1mb' });

  const document = () =>
    SwaggerModule.createDocument(
      app,
      new DocumentBuilder()
        .setTitle('AI Job Platform API')
        .setVersion('v1')
        .addBearerAuth()
        .build(),
    );
  // Swagger UI at /api/docs, document at /api/docs-json.
  SwaggerModule.setup(DOCS_PATH, app, document);
}
