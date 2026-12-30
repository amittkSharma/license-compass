import { defineConfig } from 'tsup';

export default defineConfig([
  {
    // the library: `license-compass` (runs anywhere) and `license-compass/node`
    entry: { index: 'src/index.ts', node: 'src/node.ts' },
    format: ['esm', 'cjs'],
    dts: true,
    clean: true,
    target: 'node22',
  },
  {
    entry: { cli: 'src/cli/bin.ts' },
    format: ['esm'],
    target: 'node22',
    banner: { js: '#!/usr/bin/env node' },
  },
]);
