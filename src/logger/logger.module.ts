import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { IncomingMessage } from 'node:http';
import { LoggerModule } from 'nestjs-pino';
import { REQUEST_ID_HEADER, resolveRequestId } from '../common/request-id.js';
import type { Env } from '../config/env.schema.js';

/**
 * pino JSON logs (architecture.md section 7, NFR-12). Every request gets a
 * `requestId` (the `x-request-id` header, see `requestIdMiddleware`), carried
 * by every log line written while the request runs. Credentials are redacted.
 */
@Module({
  imports: [
    LoggerModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) => ({
        pinoHttp: {
          level: config.get('LOG_LEVEL', { infer: true }),
          // `requestIdMiddleware` (setupApp) has already set `req.id` and the header.
          genReqId: (req: IncomingMessage & { id?: string }) =>
            req.id ?? resolveRequestId(req.headers[REQUEST_ID_HEADER]),
          customAttributeKeys: { reqId: 'requestId' },
          // Probes call /health every few seconds; a failing readiness check
          // is still logged by HealthController and terminus.
          autoLogging: {
            ignore: (req: IncomingMessage) =>
              req.url?.startsWith('/health') ?? false,
          },
          redact: {
            paths: [
              'req.headers.authorization',
              'req.headers.cookie',
              'res.headers["set-cookie"]',
            ],
            censor: '[REDACTED]',
          },
          transport:
            config.get('NODE_ENV', { infer: true }) === 'development'
              ? { target: 'pino-pretty', options: { singleLine: true } }
              : undefined,
        },
      }),
    }),
  ],
})
export class AppLoggerModule {}
