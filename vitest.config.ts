import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['test/**/*.test.ts'],
    // the golden tests start the CLI once per case
    testTimeout: 60_000,
  },
});
