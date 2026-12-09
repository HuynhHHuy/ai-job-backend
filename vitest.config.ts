import { defineConfig } from 'vitest/config';

export default defineConfig({
  // Resolves the path aliases declared in tsconfig.json, including the ones
  // added by `nest g library`. Requires Vite 8, which ships this option.
  resolve: { tsconfigPaths: true },
  test: {
    globals: true,
    root: './',
    include: ['**/*.spec.ts'],
    // `pnpm test:cov`: coverage of services and queue processors, where the
    // business rules live (test-plan.md OQ-T4). Reported in CI; a 70% gate
    // starts at S9-01.
    coverage: {
      provider: 'v8',
      include: ['src/**/*.service.ts', 'src/**/*.processor.ts'],
      reporter: ['text', 'json-summary'],
    },
  },
});
