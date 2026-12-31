import { copyFileSync } from 'node:fs';
import { defineConfig } from 'tsup';

/**
 * Imported by name from the other entries, so it stays a real import: CommonJS output has no code
 * splitting, and a relative import would copy validation's ~230 KB of JSON Schemas into every entry.
 */
const external = ['react', 'react-dom', 'license-compass/validation'];

export default defineConfig([
  {
    // the library: `license-compass` (runs anywhere), `license-compass/node`, and the viewer's entries
    entry: {
      index: 'src/index.ts',
      node: 'src/node.ts',
      validation: 'src/validation.ts',
      report: 'src/report.ts',
      react: 'src/react.ts',
    },
    format: ['esm', 'cjs'],
    dts: true,
    clean: true,
    target: 'node22',
    external,
    onSuccess: async () => copyFileSync('src/react/styles.css', 'dist/styles.css'),
  },
  {
    entry: { cli: 'src/cli/bin.ts' },
    format: ['esm'],
    target: 'node22',
    banner: { js: '#!/usr/bin/env node' },
    external,
  },
]);
