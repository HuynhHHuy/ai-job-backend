import type { INestApplication } from '@nestjs/common';
import {
  DocumentBuilder,
  SwaggerModule,
  type OpenAPIObject,
} from '@nestjs/swagger';

/**
 * The OpenAPI document of the API, served at /api/docs-json and written to
 * `openapi.json` by `pnpm openapi:export` (S1-02). Build it after
 * `setGlobalPrefix`, so paths carry /api/v1.
 */
export function createOpenApiDocument(app: INestApplication): OpenAPIObject {
  return SwaggerModule.createDocument(
    app,
    new DocumentBuilder()
      .setTitle('AI Job Platform API')
      .setVersion('v1')
      .addBearerAuth()
      .build(),
  );
}
