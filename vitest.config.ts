import { defineConfig } from 'vitest/config';

// Vitest runs co-located *.test.ts files. Playwright specs use *.spec.ts
// (and live under tests/) — exclude those so Vitest doesn't try to run
// them under Node and crash on `import { test } from '@playwright/test'`.
export default defineConfig({
  test: {
    include: ['src/**/*.test.ts'],
    exclude: ['tests/**', 'node_modules/**', 'dist/**'],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'lcov'],
      include: ['src/lib/**/*.ts', 'src/locator/**/*.ts', 'src/services/**/*.ts'],
      exclude: [
        'src/**/*.test.ts',
        'src/services/types.ts',
        'src/services/datasource.ts',
        'src/services/sheets.ts',
      ],
      thresholds: {
        statements: 85,
        branches: 80,
        functions: 85,
        lines: 85,
      },
    },
  },
});
