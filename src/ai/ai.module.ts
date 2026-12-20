import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../config/env.schema.js';
import { AI_PROVIDER } from './ai-provider.interface.js';
import { FakeAiProvider } from './fake-ai.provider.js';
import { GeminiProvider } from './gemini.provider.js';

@Module({
  providers: [
    {
      provide: AI_PROVIDER,
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) => {
        if (config.get('AI_PROVIDER', { infer: true }) === 'gemini') {
          return new GeminiProvider({
            apiKey: config.get('GEMINI_API_KEY', { infer: true }) ?? '',
            defaultModel: config.get('GEMINI_MODEL', { infer: true }),
            defaultEmbedModel: config.get('GEMINI_EMBED_MODEL', {
              infer: true,
            }),
          });
        }
        return new FakeAiProvider(config);
      },
    },
  ],
  exports: [AI_PROVIDER],
})
export class AiModule {}
