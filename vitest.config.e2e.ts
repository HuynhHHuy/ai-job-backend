import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    globals: true,
    root: './',
    include: ['**/*.e2e-spec.ts'],
    // Read by ConfigModule when AppModule is imported, before any test runs.
    env: { NODE_ENV: 'test', LOG_LEVEL: 'silent' },
  },
});
