import { defineConfig } from 'vitest/config';

// the golden and CLI tests start the CLI as a child process, so they need more than the default 5 s
const testTimeout = 60_000;

export default defineConfig({
  test: {
    projects: [
      { test: { name: 'unit', include: ['test/**/*.test.ts'], testTimeout } },
      // checks dist/ as a consumer sees it: `npm run test:dist` builds first
      { test: { name: 'dist', include: ['test/dist.smoke.ts'], testTimeout } },
    ],
  },
});
