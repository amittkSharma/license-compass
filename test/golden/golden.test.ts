/**
 * Golden tests: 10 representative npm-license-tracker 4.1 command lines, recorded once from the real
 * tracker and kept as files under `snapshots/`. Phase 2 points GOLDEN_BIN at the license-compass CLI;
 * the same snapshots must then still match (apart from documented changes).
 *
 *   npm test                    compare with the recorded snapshots
 *   npm run test:golden:update  re-record (only when a change is intended; review the diff)
 */
import { execFile } from 'node:child_process';
import { readdirSync, readFileSync, realpathSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, relative } from 'node:path';
import { promisify } from 'node:util';
import { describe, expect, test } from 'vitest';
import { makeFixture, makePnpmProject, makePnpProject, makeTree, writeJson } from '../helpers';

const exec = promisify(execFile);
const require = createRequire(import.meta.url);
/** The CLI under test: npm-license-tracker 4.1 until license-compass has its own. */
const BIN =
  process.env.GOLDEN_BIN ??
  join(require.resolve('npm-license-tracker/package.json'), '..', 'dist/bin/npm-tracker.js');

/** An npm workspace monorepo: web needs ui-lib (→ ui-dep), tools only has a GPL devDependency. */
function makeMonorepo(): string {
  const pkg = (name: string, license: string, deps: Record<string, string> = {}) => ({
    name,
    version: '1.0.0',
    license,
    dependencies: deps,
  });
  return makeTree(
    {
      'package.json': {
        name: 'mono',
        version: '1.0.0',
        private: true,
        workspaces: ['packages/*'],
      },
      'package-lock.json': { name: 'mono', lockfileVersion: 3, requires: true, packages: {} },
      'packages/web/package.json': {
        name: '@mono/web',
        version: '1.0.0',
        dependencies: { 'ui-lib': '^1.0.0' },
      },
      'packages/tools/package.json': {
        name: '@mono/tools',
        version: '1.0.0',
        devDependencies: { 'lint-kit': '^1.0.0' },
      },
      'node_modules/ui-lib/package.json': pkg('ui-lib', 'MIT', { 'ui-dep': '^1.0.0' }),
      'node_modules/ui-dep/package.json': pkg('ui-dep', 'BSD-3-Clause'),
      'node_modules/lint-kit/package.json': pkg('lint-kit', 'GPL-3.0-only'),
    },
    { 'node_modules/@mono/web': 'packages/web', 'node_modules/@mono/tools': 'packages/tools' },
  );
}

interface Case {
  name: string;
  /** Builds the project; returns its folder */
  project: () => string;
  /** CLI arguments; `out` is an empty folder for the reports */
  args: (root: string, out: string) => string[];
  /**
   * Compare the JSON report's packages regardless of order. Only for tracker 4.1's Yarn Plug'n'Play
   * scan, whose package order depends on which archive is read first. Phase 2 sorts them; then remove this.
   */
  anyPackageOrder?: boolean;
  /** Files to add to the project before the run (relative path → JSON) */
  files?: (root: string) => Record<string, unknown>;
}

const CASES: Case[] = [
  {
    name: '01-default-run-folder',
    project: () => makeFixture(),
    args: (root, out) => ['--path', root, '--outputDir', out],
  },
  {
    name: '02-all-formats',
    project: () => makeFixture(),
    args: (root, out) => ['--path', root, '--outputDir', out, '--format', 'all'],
  },
  {
    name: '03-ci-production-csv-markdown',
    project: () => makeFixture(),
    args: (root, out) => [
      '--path',
      root,
      '--ci',
      '--production',
      '--format',
      'csv,markdown',
      '--outputDir',
      out,
    ],
  },
  {
    name: '04-policy-violation',
    project: () => makeFixture(),
    args: (root, out) => [
      '--path',
      root,
      '--ci',
      '--format',
      'junit,html',
      '--onlyAllow',
      'MIT;ISC',
      '--outputDir',
      out,
    ],
  },
  {
    name: '05-exclusions-and-clarifications',
    project: () => makeFixture(),
    files: () => ({
      'clarifications.json': {
        '@sc/bar@2.0.0': { licenses: 'MIT' },
        'ghost@1.0.0': { licenses: 'MIT' },
      },
    }),
    args: (root, out) => [
      '--path',
      root,
      '--ci',
      '--excludePackages',
      'baz',
      '--excludePrivatePackages',
      '--clarificationsFile',
      join(root, 'clarifications.json'),
      '--outputDir',
      out,
    ],
  },
  {
    name: '06-config-file',
    project: () => makeFixture(),
    files: () => ({
      'license-tracker.json': {
        ci: true,
        production: true,
        format: ['markdown'],
        failOn: ['@strong-copyleft'],
        outputDir: 'reports',
      },
    }),
    args: (root) => ['--path', root],
  },
  {
    name: '07-monorepo-production-junit',
    project: makeMonorepo,
    args: (root, out) => [
      '--path',
      root,
      '--ci',
      '--production',
      '--format',
      'junit',
      '--failOn',
      'GPL-3.0',
      '--outputDir',
      out,
    ],
  },
  {
    name: '08-pnpm',
    project: () =>
      makePnpmProject({
        prod: ['a'],
        dev: ['d'],
        packages: [{ name: 'a', deps: ['b'] }, { name: 'b', license: 'ISC' }, { name: 'd' }],
      }),
    args: (root, out) => ['--path', root, '--ci', '--format', 'csv', '--outputDir', out],
  },
  {
    name: '09-yarn-pnp-production',
    anyPackageOrder: true,
    project: () =>
      makePnpProject({
        prod: ['a'],
        dev: ['d'],
        packages: [{ name: 'a', deps: ['b'] }, { name: 'b', license: 'Apache-2.0' }, { name: 'd' }],
      }),
    args: (root, out) => ['--path', root, '--ci', '--production', '--outputDir', out],
  },
  {
    name: '10-incomplete-scan',
    // `gone` is declared but not installed: the run must fail and write nothing
    project: () =>
      makeFixture({ dependencies: { foo: '^1.0.0', '@sc/bar': '2.0.0', gone: '1.0.0' } }),
    args: (root, out) => ['--path', root, '--ci', '--outputDir', out],
  },
];

/** Every file below `dir`, relative, sorted. */
function listFiles(dir: string): string[] {
  const found: string[] = [];
  const walk = (d: string) => {
    for (const name of readdirSync(d).sort()) {
      const full = join(d, name);
      if (statSync(full).isDirectory()) walk(full);
      else found.push(relative(dir, full).split('\\').join('/'));
    }
  };
  walk(dir);
  return found;
}

/** Replaces what differs between runs (temp folders, dates) with placeholders that are valid in file names. */
function normalizer(root: string, out: string): (text: string) => string {
  const swaps: [string, string][] = [];
  for (const [path, label] of [
    [out, '{OUT}'],
    [root, '{ROOT}'],
  ] as const) {
    for (const form of [realpathSync(path), path]) {
      swaps.push([form, label], [form.replaceAll('_', '\\_'), label]); // Markdown escapes `_`
    }
  }
  return (text) => {
    let result = text;
    for (const [from, to] of swaps) result = result.split(from).join(to);
    return result
      .replace(/\d{4}-\d{2}-\d{2}_\d{2}-\d{2}-\d{2}/g, '{RUN-TIME}')
      .replace(/\d{4}-\d{2}-\d{2}T[\d:.]+Z/g, '{TIMESTAMP}')
      .replace(/\b\d{4}-\d{2}-\d{2}\b/g, '{DATE}');
  };
}

describe('npm-license-tracker 4.1 behaviour', () => {
  test.each(CASES)('$name', async (c) => {
    const root = c.project();
    for (const [file, data] of Object.entries(c.files?.(root) ?? {}))
      writeJson(join(root, file), data);
    const out = makeTree({});
    const result = await exec(process.execPath, [BIN, ...c.args(root, out)], { cwd: root }).then(
      ({ stdout, stderr }) => ({ code: 0, stdout, stderr }),
      (err: { code: number; stdout: string; stderr: string }) => err,
    );
    const clean = normalizer(root, out);
    const dir = join(import.meta.dirname, 'snapshots', c.name);
    const reportsAt = c.name === '06-config-file' ? join(root, 'reports') : out;
    let files: string[] = [];
    try {
      files = listFiles(reportsAt);
    } catch {}
    await expect(
      [
        `exit code: ${result.code}`,
        `files:\n${files.map((f) => `  ${clean(f)}`).join('\n') || '  (none)'}`,
        `stdout:\n${clean(result.stdout)}`,
        `stderr:\n${clean(result.stderr)}`,
      ].join('\n\n'),
    ).toMatchFileSnapshot(join(dir, '_run.txt'));
    for (const file of files) {
      let text = readFileSync(join(reportsAt, file), 'utf8');
      if (c.anyPackageOrder && file.endsWith('.json')) {
        const report = JSON.parse(text);
        const { packages } = report.license;
        report.license.packages = Object.fromEntries(
          Object.keys(packages)
            .sort()
            .map((key) => [key, packages[key]]),
        );
        text = `${JSON.stringify(report, null, 2)}\n`;
      }
      await expect(clean(text)).toMatchFileSnapshot(join(dir, clean(file)));
    }
  });
});
