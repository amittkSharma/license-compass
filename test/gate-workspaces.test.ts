// license-compliance-gate's workspace tests (test/scan.test.ts there), against findWorkspaceMembers.
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { test } from 'vitest';
import { realPath } from '../src/node/fs';
import { findWorkspaceMembers } from '../src/node/workspaces';
import { makeTree } from './helpers';

/** packages/pkg-a, packages/pkg-b, tools/cli and apps/web, each with a package.json. */
const workspace = (root: object) =>
  makeTree({
    'package.json': root,
    'packages/pkg-a/package.json': {},
    'packages/pkg-b/package.json': {},
    'tools/cli/package.json': {},
    'apps/web/package.json': {},
  });

const membersOf = (root: string) =>
  findWorkspaceMembers(root)
    .map((dir) => relative(realPath(root), dir).split('\\').join('/'))
    .sort();

/** A workspace declared in pnpm-workspace.yaml only. */
const pnpm = (yaml: string) => {
  const root = workspace({ name: 'mono' });
  writeFileSync(join(root, 'pnpm-workspace.yaml'), yaml);
  return membersOf(root);
};

test('a trailing /* means every folder in it', () => {
  assert.deepEqual(membersOf(workspace({ workspaces: ['packages/*'] })), [
    'packages/pkg-a',
    'packages/pkg-b',
  ]);
});

test('an exact path is one member', () => {
  assert.deepEqual(membersOf(workspace({ workspaces: ['tools/cli'] })), ['tools/cli']);
});

test('** is supported (the gate skipped it), and a folder that does not exist matches nothing', () => {
  assert.deepEqual(membersOf(workspace({ workspaces: ['packages/**', 'tools/cli'] })), [
    'packages/pkg-a',
    'packages/pkg-b',
    'tools/cli',
  ]);
  assert.deepEqual(membersOf(workspace({ workspaces: ['missing/*'] })), []);
});

test('pnpm-workspace.yaml: the packages list, with or without quotes', () => {
  assert.deepEqual(pnpm(`packages:\n  - 'packages/*'\n  - "apps/*"\n  - tools/cli\n`), [
    'apps/web',
    'packages/pkg-a',
    'packages/pkg-b',
    'tools/cli',
  ]);
});

test('pnpm-workspace.yaml: comments and blank lines, also a comment at the start of a line in the list', () => {
  const yaml = `# root config\npackages:\n  - 'packages/*' # workspace packages\n\n# the apps\n  - 'apps/*'\n`;
  assert.deepEqual(pnpm(yaml), ['apps/web', 'packages/pkg-a', 'packages/pkg-b']);
});

test('pnpm-workspace.yaml: the list ends with the next key; no packages key means no members', () => {
  assert.deepEqual(pnpm(`packages:\n  - 'packages/*'\nonlyBuiltDependencies:\n  - tools/cli\n`), [
    'packages/pkg-a',
    'packages/pkg-b',
  ]);
  assert.deepEqual(pnpm('onlyBuiltDependencies:\n  - tools/cli\n'), []);
});
