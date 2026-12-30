import { defineConfig } from 'tsup';

// One entry per public import path; more are added as the code moves in (see the plan, §3).
export default defineConfig({
  entry: { index: 'src/index.ts' },
  format: ['esm', 'cjs'],
  dts: true,
  clean: true,
  target: 'node22',
});
