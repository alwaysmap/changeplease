import { defineConfig } from 'vitest/config';

// Vitest runs co-located *.test.ts files. Playwright specs use *.spec.ts
// (and live under tests/) — exclude those so Vitest doesn't try to run
// them under Node and crash on `import { test } from '@playwright/test'`.
export default defineConfig({
  test: {
    include: ['src/**/*.test.ts'],
    exclude: ['tests/**', 'node_modules/**', 'dist/**'],
  },
});
