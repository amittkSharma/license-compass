import { execFile } from 'node:child_process';
import { mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { expect, it } from 'vitest';
import { initConfig, run } from '../src/node';
import { makeFixture, makeTree, patchPackage, recordingLog, writeJson } from './helpers';

const exec = promisify(execFile);
const readConfig = (root: string) =>
  JSON.parse(readFileSync(join(root, 'license-compass.json'), 'utf8'));

it('allows every license in use, so the next run passes and a new license fails it', async () => {
  const root = makeFixture();
  const { info, log } = recordingLog();
  await initConfig({ path: root }, log);
  expect(readConfig(root)).toEqual({ onlyAllow: ['Apache-2.0', 'ISC', 'MIT'] });
  expect(info).toEqual([
    `Wrote ${join(root, 'license-compass.json')}: 3 licenses allowed (Apache-2.0, ISC, MIT)`,
  ]);

  const quiet = recordingLog().log;
  await run({ path: root, config: true, outputDir: makeTree({}) }, quiet);
  patchPackage(root, 'baz', { license: 'GPL-3.0' });
  await expect(run({ path: root, config: true, outputDir: makeTree({}) }, quiet)).rejects.toThrow(
    /baz:3.0.0 \(GPL-3.0\): not allowed by the onlyAllow list/,
  );
});

it('makes each package without a readable license an exception to check, not UNKNOWN allowed', async () => {
  const root = makeFixture();
  patchPackage(root, 'foo', { license: 'SEE LICENSE IN EULA.txt' });
  const { warn, log } = recordingLog();
  await initConfig({ path: root }, log);

  const config = readConfig(root);
  expect(config.onlyAllow).not.toContainEqual(expect.stringMatching(/unknown|custom|information/i));
  expect(config.exceptions).toEqual([
    { package: 'foo@1.0.0', reason: expect.stringMatching(/^TODO: license not detected \(.+\)/) },
  ]);
  expect(warn[0]).toMatch(/^Check by hand: 1 package\(s\) .*: foo@1\.0\.0$/);
  await run({ path: root, config: true, outputDir: makeTree({}) }, recordingLog().log);
});

it('keeps the scan options given, with paths relative to the config', async () => {
  const root = makeFixture();
  mkdirSync(join(root, 'config'));
  const clarifications = writeJson(join(root, 'config', 'clarify.json'), {});
  await initConfig(
    { path: root, production: true, excludePackages: ['baz'], clarificationsFile: clarifications },
    recordingLog().log,
  );
  expect(readConfig(root)).toMatchObject({
    production: true,
    excludePackages: ['baz'],
    clarificationsFile: 'config/clarify.json',
  });
});

it('refuses to replace a config, from the CLI with exit code 3', async () => {
  const root = makeFixture({ licenseCompass: { onlyAllow: ['MIT'] } });
  const error = await exec(process.execPath, [
    '--import',
    'tsx',
    'src/cli/bin.ts',
    'init',
    root,
  ]).catch((e: { code: number; stderr: string }) => e);
  expect(error).toMatchObject({ code: 3 });
  expect((error as { stderr: string }).stderr).toContain(
    'Error: There is a config already: package.json (licenseCompass). Edit it instead',
  );
});

it('points out a strong copyleft license it allows', async () => {
  const root = makeFixture();
  patchPackage(root, 'baz', { license: 'GPL-2.0' });
  const { warn, log } = recordingLog();
  await initConfig({ path: root }, log);
  expect(warn).toEqual([
    'Note: GPL-2.0 is a strong copyleft license, allowed because a dependency uses it today; remove it from onlyAllow unless that is intended',
  ]);
});
