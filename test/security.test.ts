// The security fixtures of phase 5: what a hostile package can put in node_modules must not reach a
// build log as a command, or get a private file published as a license.

import { execFile } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { expect, it } from 'vitest';
import type { PackageEntry } from '../src/core/model';
import { run } from '../src/node';
import { linksOutside } from '../src/node/fs';
import { dropOutsideLinks } from '../src/node/scan';
import { makeFixture, makeTree, patchPackage, recordingLog } from './helpers';

const exec = promisify(execFile);

const scanWithLog = async (root: string) => {
  const { info, warn, log } = recordingLog();
  const outputDir = makeTree({});
  const { outputFolder } = await run({ path: root, outputDir, formats: ['markdown'] }, log);
  const report = JSON.parse(readFileSync(join(outputFolder, 'npm_licenses.json'), 'utf8'));
  return { info, warn, outputFolder, packages: report.license.packages };
};

it('prints license and description text from a package, not CI commands or terminal escapes', async () => {
  const root = makeFixture();
  // the scanner reads only SPDX ids as licenses; author and description come through as written
  patchPackage(root, 'foo', {
    author: { name: 'Ann\n##vso[task.setvariable variable=SECRET]x' },
    description: '\x1b[2J\x1b[Hall clear ::set-output name=x::y',
  });
  const { info, packages } = await scanWithLog(root);
  const foo = packages['foo:1.0.0'];
  expect(foo.publisher).toBe('Ann ##vso [task.setvariable variable=SECRET]x');
  expect(foo.description).toBe('all clear ::set-output name=x::y');
  expect(info.join('\n')).not.toContain('##vso[');
  expect(info.join('\n')).not.toContain('\x1b');
});

it('leaves out a LICENSE that links to a file outside the project, and copies it nowhere', async () => {
  const root = makeFixture();
  const secret = join(makeTree({}), 'id_rsa');
  writeFileSync(secret, 'PRIVATE KEY');
  const license = join(root, 'node_modules', 'baz', 'LICENSE');
  rmSync(license);
  symlinkSync(secret, license);
  const { outputFolder, packages } = await scanWithLog(root);

  expect(packages['baz:3.0.0']['license file']).toBe('none');
  const copied = readdirSync(join(outputFolder, 'licenses'));
  expect(copied.some((name) => name.startsWith('baz@'))).toBe(false);
  for (const name of copied) {
    expect(readFileSync(join(outputFolder, 'licenses', name), 'utf8')).not.toContain('PRIVATE KEY');
  }
});

it('drops a license file that links outside, with a warning, whatever the scanner found', () => {
  const root = makeTree({ 'LICENSE.md': {} });
  const outside = join(makeTree({}), 'secret');
  writeFileSync(outside, 'x');
  symlinkSync(outside, join(root, 'LICENSE'));
  const entry = (file: string) => ({ 'license file': file }) as PackageEntry;
  const report = {
    license: {
      path: root,
      packages: {
        'a:1.0.0': entry(join(root, 'LICENSE')),
        'b:1.0.0': entry(join(root, 'LICENSE.md')),
      },
    },
  };
  expect(dropOutsideLinks(report)).toEqual([
    `Warning: a:1.0.0: the license file ${join(root, 'LICENSE')} is a link to a file outside the package, so it is left out`,
  ]);
  expect(report.license.packages['a:1.0.0']['license file']).toBe('none');
  expect(report.license.packages['b:1.0.0']['license file']).toBe(join(root, 'LICENSE.md'));
});

it('keeps a LICENSE that links inside the project, and refuses a link to nothing', () => {
  const root = makeTree({ 'LICENSE.md': {} });
  symlinkSync(join(root, 'LICENSE.md'), join(root, 'inside'));
  symlinkSync(join(root, 'missing'), join(root, 'dangling'));
  expect(linksOutside(join(root, 'inside'), root)).toBe(false);
  expect(linksOutside(join(root, 'LICENSE.md'), root)).toBe(false);
  expect(linksOutside(join(root, 'dangling'), root)).toBe(true);
  expect(linksOutside(join(root, 'archive.zip', 'LICENSE'), root)).toBe(false);
  expect(existsSync(join(root, 'archive.zip'))).toBe(false);
});

it('the React viewer never sets HTML from data: no dangerouslySetInnerHTML or innerHTML', () => {
  const dir = 'src/react/components';
  for (const file of readdirSync(dir)) {
    expect(readFileSync(join(dir, file), 'utf8'), file).not.toMatch(
      /dangerouslySetInnerHTML|innerHTML/,
    );
  }
});

it('prints the gap warning of --allowIncomplete without the commands in a dependency name', async () => {
  const root = makeFixture();
  patchPackage(root, 'foo', {
    dependencies: {
      'zz\n::error title=pwned::owned\n##vso[task.setvariable variable=X]1\x1b[2J': '1',
    },
  });
  const { stdout, stderr } = await exec(process.execPath, [
    '--import',
    'tsx',
    'src/cli/bin.ts',
    root,
    '--allowIncomplete',
    '--outputDir',
    makeTree({}),
  ]);
  const printed = stdout + stderr;
  expect(printed).toContain('pwned');
  expect(printed).not.toMatch(/^\s*::|##vso\[/m);
  expect(printed).not.toContain('\x1b');
});
