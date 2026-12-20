import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../config/env.schema.js';
import { AI_PROVIDER } from './ai-provider.interface.js';
import { FakeAiProvider } from './fake-ai.provider.js';

@Module({
  providers: [
    {
      provide: AI_PROVIDER,
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) => {
        const provider = config.get('AI_PROVIDER', { infer: true });
        if (provider !== 'fake') {
          throw new Error(
            `AI_PROVIDER="${provider}" is not implemented yet (wired in S4-02)`,
          );
        }
        return new FakeAiProvider(config);
      },
    },
  ],
  exports: [AI_PROVIDER],
})
export class AiModule {}
