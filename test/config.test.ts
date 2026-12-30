import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, realpathSync } from 'node:fs';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { test } from 'vitest';
import { LicensePolicyError, run } from '../src/node';
import { loadConfig } from '../src/node/config';
import { makeFixture, makeTree, recordingLog, writeJson } from './helpers';

const patchRoot = (root: string, patch: object) => {
  const file = join(root, 'package.json');
  writeJson(file, { ...JSON.parse(readFileSync(file, 'utf8')), ...patch });
};

const exec = promisify(execFile);
const cli = (...args: string[]) =>
  exec(process.execPath, ['--import', 'tsx', 'src/cli/bin.ts', ...args]);

/** Runs `run()` and returns what it would print. */
const capture = async (
  options: Parameters<typeof run>[0],
): Promise<{ out: string; warnings: string[]; error?: unknown }> => {
  const { info, warn, log } = recordingLog();
  try {
    await run(options, log);
    return { out: info.join('\n'), warnings: warn };
  } catch (error) {
    return { out: info.join('\n'), warnings: warn, error };
  }
};

test('license-compass.json is read: lists, formats, and paths relative to the file', async () => {
  const root = makeFixture();
  const out = makeTree({});
  writeJson(join(root, 'license-compass.json'), {
    format: ['markdown'],
    outputDir: 'reports', // relative to the config file
    ci: true,
    onlyAllow: ['@permissive'],
    excludePackages: ['baz'],
  });
  const { out: printed, error } = await capture({ path: root, config: true });
  assert.equal(error, undefined);
  const dir = join(root, 'reports');
  assert.ok(existsSync(join(dir, 'npm_licenses.md')));
  const report = JSON.parse(readFileSync(join(dir, 'npm_licenses.json'), 'utf8'));
  assert.ok(!report.license.packages['baz:3.0.0']); // excluded by the config
  assert.match(printed, /^Config: license-compass\.json$/m);
  assert.match(printed, /^Policy: passed \(rules from license-compass\.json\)$/m);
  assert.ok(!existsSync(join(out, 'npm_licenses'))); // nothing anywhere else
});

test('the "licenseCompass" key in package.json works too; options passed to run() win', async () => {
  const root = makeFixture();
  patchRoot(root, { licenseCompass: { failOn: ['MIT'], ci: true } });
  const outputDir = makeTree({});
  const { out, error } = await capture({ path: root, config: true, outputDir });
  assert.ok(error instanceof LicensePolicyError);
  assert.match(out, /^Config: package\.json \(licenseCompass\)$/m);
  assert.ok(existsSync(join(outputDir, 'npm_licenses.json'))); // ci from the config, outputDir from run()
  // a rule given directly replaces the config's
  const passed = await capture({ path: root, config: true, outputDir, failOn: ['GPL-3.0'] });
  assert.equal(passed.error, undefined);
  assert.match(passed.out, /^Policy: passed$/m);
});

test('the old npm-license-tracker names still work, with a notice to rename them', async () => {
  const root = makeFixture();
  writeJson(join(root, 'license-tracker.json'), { failOn: ['GPL-3.0'] });
  const { out, warnings, error } = await capture({
    path: root,
    config: true,
    outputDir: makeTree({}),
  });
  assert.equal(error, undefined);
  assert.match(out, /^Config: license-tracker\.json$/m);
  assert.deepEqual(warnings, [
    "Notice: license-tracker.json has npm-license-tracker's name; rename it to license-compass.json",
  ]);

  const other = makeFixture();
  patchRoot(other, { licenseTracker: { failOn: ['GPL-3.0'] } });
  const key = await capture({ path: other, config: true, outputDir: makeTree({}) });
  assert.match(key.warnings[0], /package\.json \(licenseTracker\).*rename it to .*licenseCompass/);
});

test('an old and a new config in one folder is an error, not a silent pick', () => {
  const root = makeFixture();
  writeJson(join(root, 'license-tracker.json'), {});
  writeJson(join(root, 'license-compass.json'), {});
  assert.throws(
    () => loadConfig(root, true),
    /more than one config \(license-compass\.json, license-tracker\.json\)/,
  );
});

test('without config: true, run() reads no config file', async () => {
  const root = makeFixture();
  writeJson(join(root, 'license-compass.json'), { failOn: ['MIT'] });
  const { error, out } = await capture({ path: root, outputDir: makeTree({}) });
  assert.equal(error, undefined);
  assert.doesNotMatch(out, /Config:/);
});

test('a workspace member uses the workspace root config when it has none', () => {
  const root = makeFixture({ workspaces: ['packages/*'] });
  mkdirSync(join(root, 'packages', 'app'), { recursive: true });
  writeJson(join(root, 'packages', 'app', 'package.json'), { name: 'app', version: '1.0.0' });
  writeJson(join(root, 'license-compass.json'), { production: true, clarificationsFile: 'c.json' });
  const found = loadConfig(join(root, 'packages', 'app'), true);
  assert.equal(found?.label, '../../license-compass.json');
  assert.deepEqual(found?.options, {
    production: true,
    clarificationsFile: join(realpathSync(root), 'c.json'),
  });
  // its own config wins
  writeJson(join(root, 'packages', 'app', 'license-compass.json'), { ci: true });
  assert.deepEqual(loadConfig(join(root, 'packages', 'app'), true)?.options, { ci: true });
});

test('config files are checked strictly', () => {
  const root = makeFixture();
  const file = join(root, 'license-compass.json');
  const bad = (data: unknown, message: RegExp) => {
    writeJson(file, data);
    assert.throws(() => loadConfig(root, true), message);
  };
  bad(
    { onlyallow: ['MIT'] },
    /license-compass\.json: unknown option "onlyallow"\. Did you mean "onlyAllow"\?/,
  );
  bad({ fomrat: 'all' }, /unknown option "fomrat"\. Did you mean "format"\?/);
  bad({ path: '.' }, /unknown option "path"/);
  bad({ production: 'yes' }, /"production" must be true or false/);
  bad({ failOn: 'MIT;ISC' }, /"failOn" must be a list of strings, such as \["MIT"\]/);
  bad({ format: 'csv' }, /"format" must be "all" or a list, such as \["html", "csv"\]/);
  bad({ outputDir: 3 }, /"outputDir" must be a string/);
  // an empty rule list would quietly turn the license check off
  bad(
    { onlyAllow: [] },
    /"onlyAllow" is empty, so it would check nothing: list at least one license, or remove it/,
  );
  bad({ failOn: [' '] }, /"failOn" is empty/);
  bad([], /must be a JSON object/);
  // both places at once is ambiguous
  writeJson(file, {});
  patchRoot(root, { licenseCompass: {} });
  assert.throws(
    () => loadConfig(root, true),
    /has more than one config \(license-compass\.json, package\.json \(licenseCompass\)\): keep one/,
  );
  // an explicit file must exist
  assert.throws(() => loadConfig(root, join(root, 'nope.json')), /Cannot read config file/);
});

test('CLI: finds the config, a flag overrides it, --no-config ignores it, --config picks one', async () => {
  const root = makeFixture();
  const outputDir = makeTree({});
  writeJson(join(root, 'license-compass.json'), { onlyAllow: ['ISC'], ci: true, outputDir });
  await assert.rejects(cli('--path', root), (err: { code: number; stdout: string }) => {
    assert.equal(err.code, 1);
    assert.match(err.stdout, /^Config: license-compass\.json$/m);
    return true;
  });
  const flag = await cli('--path', root, '--onlyAllow', '@permissive');
  assert.match(flag.stdout, /^Policy: passed$/m);
  const none = await cli('--path', root, '--no-config', '--outputDir', makeTree({}));
  assert.doesNotMatch(none.stdout, /Config:/);
  const other = writeJson(join(makeTree({}), 'strict.json'), { failOn: ['GPL-3.0'], ci: true });
  const picked = await cli('--path', root, '--config', other, '--outputDir', outputDir);
  assert.match(picked.stdout, /^Config: .*strict\.json$/m);
  assert.match(picked.stdout, /^Policy: passed \(rules from .*strict\.json\)$/m);
  // config errors fail before any work
  writeJson(join(root, 'license-compass.json'), { onlyAlow: ['MIT'] });
  await assert.rejects(cli('--path', root), /Did you mean "onlyAllow"/);
});
