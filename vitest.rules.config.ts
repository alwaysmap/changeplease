import { defineConfig } from 'vitest/config';

// Dedicated Vitest config for Firestore Security Rules emulator tests.
// Invoked via `pnpm test:rules` inside `firebase emulators:exec --only auth,firestore`.
export default defineConfig({
  test: {
    include: ['tests/firestore-rules.test.ts'],
    testTimeout: 15_000,
  },
});
