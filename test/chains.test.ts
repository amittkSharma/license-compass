import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { test } from 'vitest';
import { formatChain } from '../src/core/model';
import { dependencyChains } from '../src/node/chains';
import { declaredDependencies, declaredIn } from '../src/node/project';
import { renderHtmlReport } from '../src/report/html';
import { renderMarkdownReport } from '../src/report/markdown';
import { makePnpmLikeProject, makeTree } from './helpers';

const pkg = (name: string, version = '1.0.0', dependencies: object = {}) => ({
  name,
  version,
  license: 'MIT',
  dependencies,
});

/** Every chain in `root`, as `key -> formatted chain`. */
const chainsIn = (root: string, manifest: Record<string, unknown>, members: string[] = []) => {
  const start = (dir: string, data: Record<string, unknown>) => ({
    name: String(data.name),
    dir,
    declared: declaredDependencies(data),
  });
  const chains = dependencyChains([
    start(root, manifest),
    ...members.map((m) => ({
      name: m.split('/').pop() as string,
      dir: join(root, m),
      declared: declaredIn(join(root, m)),
    })),
  ]);
  return Object.fromEntries([...chains].map(([key, chain]) => [key, formatChain(chain)]));
};

test('a hoisted package is reached through the package that needs it, not from the project', () => {
  const manifest = { name: 'app', dependencies: { kit: '1.0.0' } };
  const root = makeTree({
    'package.json': manifest,
    'node_modules/kit/package.json': pkg('kit', '1.0.0', { lib: '2.1.0' }),
    // installed flat beside kit, as npm hoists it
    'node_modules/lib/package.json': pkg('lib', '2.1.0'),
  });
  assert.deepEqual(chainsIn(root, manifest), {
    'kit:1.0.0': 'app → kit@1.0.0 (production)',
    'lib:2.1.0': 'app → kit@1.0.0 → lib@2.1.0 (production)',
  });
});

test('a package production code loads gets its production chain, even when a devDependency is shorter', () => {
  const manifest = {
    name: 'app',
    dependencies: { kit: '1.0.0' },
    devDependencies: { lib: '1.0.0' },
  };
  const root = makeTree({
    'package.json': manifest,
    'node_modules/kit/package.json': pkg('kit', '1.0.0', { lib: '1.0.0' }),
    'node_modules/lib/package.json': pkg('lib'),
    'node_modules/jest/package.json': pkg('jest'),
  });
  assert.equal(chainsIn(root, manifest)['lib:1.0.0'], 'app → kit@1.0.0 → lib@1.0.0 (production)');
  const devOnly = { ...manifest, devDependencies: { jest: '1.0.0' } };
  assert.equal(chainsIn(root, devOnly)['jest:1.0.0'], 'app → jest@1.0.0 (development)');
});

test('two versions of a package each get the chain to their own copy', () => {
  const manifest = { name: 'app', dependencies: { kit: '1.0.0', lib: '2.0.0' } };
  const root = makeTree({
    'package.json': manifest,
    'node_modules/kit/package.json': pkg('kit', '1.0.0', { lib: '1.0.0' }),
    'node_modules/kit/node_modules/lib/package.json': pkg('lib', '1.0.0'),
    'node_modules/lib/package.json': pkg('lib', '2.0.0'),
  });
  const chains = chainsIn(root, manifest);
  assert.equal(chains['lib:1.0.0'], 'app → kit@1.0.0 → lib@1.0.0 (production)');
  assert.equal(chains['lib:2.0.0'], 'app → lib@2.0.0 (production)');
});

test('a dependency only a workspace member declares starts at that member', () => {
  const manifest = { name: 'mono', workspaces: ['packages/*'] };
  const root = makeTree({
    'package.json': manifest,
    'packages/web/package.json': { name: 'web', dependencies: { kit: '1.0.0' } },
    'node_modules/kit/package.json': pkg('kit'),
  });
  assert.deepEqual(chainsIn(root, manifest, ['packages/web']), {
    'kit:1.0.0': 'web → kit@1.0.0 (production)',
  });
});

test("pnpm: chains follow the store's symlinks; a scoped name keys like the report", () => {
  const root = makePnpmLikeProject();
  assert.deepEqual(chainsIn(root, { name: 'pnpm-app', dependencies: { a: '1.0.0' } }), {
    'a:1.0.0': 'pnpm-app → a@1.0.0 (production)',
    'b:1.0.0': 'pnpm-app → a@1.0.0 → b@1.0.0 (production)',
  });
  const scoped = makeTree({
    'package.json': { name: 'app' },
    'node_modules/@sc/bar/package.json': pkg('@sc/bar'),
  });
  assert.deepEqual(
    Object.keys(chainsIn(scoped, { name: 'app', dependencies: { '@sc/bar': '1' } })),
    ['@sc-bar:1.0.0'],
  );
});

test('the why line is escaped in the reports like any other package data', () => {
  const report = {
    license: {
      path: '/p',
      packages: {
        'x:1.0.0': {
          'package name': 'x',
          'package version': '1.0.0',
          licenses: 'GPL-3.0',
        },
      },
    },
  } as never;
  const why = { path: ['app', '<img src=x onerror=alert(1)>@1.0.0', 'x@1.0.0'], production: true };
  const meta = {
    projectName: 'app',
    generatedAt: new Date(0),
    violations: [{ package: 'x:1.0.0', licenses: 'GPL-3.0', rule: 'failOn' as const, why }],
  };
  const html = renderHtmlReport(report, meta);
  assert.match(
    html,
    /why: app → &lt;img src=x onerror=alert\(1\)&gt;@1\.0\.0 → x@1\.0\.0 \(production\)/,
  );
  assert.doesNotMatch(html, /<img src=x/);
  assert.match(
    renderMarkdownReport(report, meta),
    /\n {2}- why: app → .* → x@1\.0\.0 \(production\)/,
  );
});

test('CLI: each violation says why the package is installed', async () => {
  const manifest = { name: 'app', version: '1.0.0', dependencies: { kit: '1.4.0' } };
  const root = makeTree({
    'package.json': manifest,
    'node_modules/kit/package.json': pkg('kit', '1.4.0', { lib: '2.1.0' }),
    'node_modules/lib/package.json': { ...pkg('lib', '2.1.0'), license: 'GPL-3.0-only' },
  });
  const cli = promisify(execFile)(process.execPath, [
    '--import',
    'tsx',
    'src/cli/bin.ts',
    '--path',
    root,
    '--outputDir',
    makeTree({}),
    '--failOn',
    '@strong-copyleft',
  ]);
  await assert.rejects(cli, (err: { code: number; stderr: string }) => {
    assert.equal(err.code, 1);
    assert.match(
      err.stderr,
      / {2}lib:2\.1\.0 \(GPL-3\.0-only\): license is on the failOn list\n {4}why: app → kit@1\.4\.0 → lib@2\.1\.0 \(production\)/,
    );
    return true;
  });
});
