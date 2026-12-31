import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

// the golden and CLI tests start the CLI as a child process, so they need more than the default 5 s
const testTimeout = 60_000;

/**
 * `license-compass/validation` is imported by name, not by a relative path, so the bundler leaves it as a
 * real import (see tsup.config.ts). Tests run the source, so the name points at it here.
 */
const resolve = {
  alias: {
    'license-compass/validation': fileURLToPath(new URL('./src/validation.ts', import.meta.url)),
  },
};

export default defineConfig({
  resolve,
  test: {
    projects: [
      {
        resolve,
        test: {
          name: 'unit',
          include: ['test/**/*.test.ts'],
          exclude: ['test/react/**'],
          testTimeout,
        },
      },
      {
        resolve,
        test: {
          name: 'react',
          include: ['test/react/**/*.test.{ts,tsx}'],
          environment: 'jsdom',
          globals: true,
          setupFiles: ['./test/react/setup.ts'],
        },
      },
      // checks dist/ as a consumer sees it: `npm run test:dist` builds first
      { test: { name: 'dist', include: ['test/dist.smoke.ts'], testTimeout } },
    ],
  },
});
