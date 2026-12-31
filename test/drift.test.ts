import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { test } from 'vitest';
import { compareSnapshots, LicenseDriftError } from '../src/index';
import { drift } from '../src/node';
import { makeFixture, makeTree, patchPackage, recordingLog, writeJson } from './helpers';

const cli = (...args: string[]) =>
  promisify(execFile)(process.execPath, ['--import', 'tsx', 'src/cli/bin.ts', ...args]);

test('compare: added, removed, a version bump, and a license change at the same version', () => {
  const result = compareSnapshots(
    { 'a:1.0.0': 'MIT', 'b:1.0.0': 'MIT', 'c:1.0.0': 'ISC' },
    { 'a:1.1.0': 'MIT', 'c:1.0.0': 'Apache-2.0', 'd:1.0.0': 'MIT' },
  );
  assert.deepEqual(result.added, [{ key: 'd:1.0.0', licenses: 'MIT' }]);
  assert.deepEqual(result.removed, [{ key: 'b:1.0.0', licenses: 'MIT' }]);
  assert.deepEqual(result.changed, [
    { name: 'a', from: '1.0.0', to: '1.1.0', fromLicenses: 'MIT', toLicenses: 'MIT' },
    { name: 'c', from: '1.0.0', to: '1.0.0', fromLicenses: 'ISC', toLicenses: 'Apache-2.0' },
  ]);
  assert.deepEqual(result.newLicenses, ['Apache-2.0']);
});

test('compare: with several versions of a package there is no "changed", only added and removed', () => {
  const result = compareSnapshots(
    { 'a:1.0.0': 'MIT', 'a:2.0.0': 'MIT' },
    { 'a:2.0.0': 'MIT', 'a:3.0.0': 'MIT' },
  );
  assert.deepEqual(result.added, [{ key: 'a:3.0.0', licenses: 'MIT' }]);
  assert.deepEqual(result.removed, [{ key: 'a:1.0.0', licenses: 'MIT' }]);
  assert.deepEqual(result.changed, []);
  assert.deepEqual(compareSnapshots({ 'a:1.0.0': 'MIT' }, { 'a:1.0.0': 'MIT' }).newLicenses, []);
});

/** drift() on `root`, returning what it logged and the error it failed with, if any. */
const driftOf = async (root: string, options: object = {}) => {
  const { info, warn, log } = recordingLog();
  try {
    const result = await drift({ path: root, ...options }, log);
    return { result, info: info.join('\n'), warn: warn.join('\n') };
  } catch (error) {
    return { error, info: info.join('\n'), warn: warn.join('\n') };
  }
};

test('without a baseline the scan is saved as one, sorted, and the run passes', async () => {
  const root = makeFixture();
  const first = await driftOf(root);
  const file = join(root, 'license-compass.baseline.json');
  assert.equal(first.result?.saved, file);
  assert.match(first.info, /No baseline at .*: saved this scan \(4 packages\) as the baseline/);
  assert.equal(
    readFileSync(file, 'utf8'),
    `${JSON.stringify(
      {
        packages: {
          '@sc-bar:2.0.0': 'ISC',
          'baz:3.0.0': 'Apache-2.0',
          'foo:1.0.0': 'MIT',
          'foo:2.0.0': 'MIT OR ISC',
        },
      },
      null,
      2,
    )}\n`,
  );
  const second = await driftOf(root);
  assert.equal(second.error, undefined);
  assert.match(second.info, /^Added: 0$/m);
});

test('a license new since the baseline fails the run and says why the package is there', async () => {
  const root = makeFixture();
  await driftOf(root);
  patchPackage(root, '@sc/bar', { license: 'GPL-3.0-only' });
  const { error, info } = await driftOf(root);
  assert.ok(error instanceof LicenseDriftError);
  assert.equal(
    error.message,
    '1 license is new since the baseline: GPL-3.0-only. Check it, then accept with --update-baseline',
  );
  assert.match(info, /^ {2}~ @sc-bar: 2\.0\.0 -> 2\.0\.0 \(license ISC -> GPL-3\.0-only\)$/m);
  assert.match(
    info,
    /^ {2}@sc-bar:2\.0\.0 \(GPL-3\.0-only\)\n {4}why: fx → @sc\/bar@2\.0\.0 \(production\)$/m,
  );
});

test('--update-baseline accepts the changes; --fail-on-change fails on any change', async () => {
  const root = makeFixture();
  await driftOf(root);
  patchPackage(root, '@sc/bar', { license: 'GPL-3.0-only' });
  const accepted = await driftOf(root, { updateBaseline: true });
  assert.equal(accepted.error, undefined);
  assert.equal((await driftOf(root)).error, undefined);

  // a version bump under the same license is no new license: it passes, unless any change fails
  patchPackage(root, 'baz', { version: '3.1.0' });
  assert.equal((await driftOf(root)).error, undefined);
  const strict = await driftOf(root, { failOnChange: true });
  assert.ok(strict.error instanceof LicenseDriftError);
  assert.match(strict.info, /^ {2}~ baz: 3\.0\.0 -> 3\.1\.0$/m);
});

test("license-compliance-gate's baseline is read, with a notice to save it again", async () => {
  const root = makeFixture();
  const baseline = writeJson(join(makeTree({}), 'baseline.json'), {
    source: 'unknown',
    components: [
      { name: '@sc/bar', version: '2.0.0', licenses: [{ id: 'ISC', name: 'ISC' }] },
      { name: 'foo', version: '1.0.0', licenses: [{ id: 'MIT', name: 'MIT' }] },
    ],
  });
  const { error, info, warn } = await driftOf(root, { baseline });
  assert.ok(error instanceof LicenseDriftError, 'Apache-2.0 and "MIT OR ISC" are new');
  assert.match(
    warn,
    /is license-compliance-gate's baseline; once nothing new is reported, run "license-compass drift --update-baseline" without --baseline to save license-compass.baseline.json/,
  );
  assert.match(info, /^Baseline: .* \(2 packages\)$/m);
  assert.match(info, /^New licenses: Apache-2\.0, MIT OR ISC$/m);
});

test('an unreadable or malformed baseline is an error, not an empty baseline', async () => {
  const root = makeFixture();
  const bad = writeJson(join(makeTree({}), 'b.json'), { packages: { 'a:1.0.0': 1 } });
  const { error } = await driftOf(root, { baseline: bad });
  assert.match(String(error), /must hold \{ "packages": \{ "name:version": "license" \} \}/);
});

test('CLI: drift exit codes, and its options are its own', async () => {
  const root = makeFixture();
  const saved = await cli('drift', root);
  assert.match(saved.stdout, /saved this scan/);
  patchPackage(root, '@sc/bar', { license: 'GPL-3.0-only' });
  await assert.rejects(cli('drift', root), (err: { code: number; stderr: string }) => {
    assert.equal(err.code, 1);
    assert.match(err.stderr, /^Error: 1 license is new since the baseline: GPL-3\.0-only/m);
    return true;
  });
  await cli('drift', root, '--update-baseline');
  // --production after "drift" is drift's: baz, a devDependency, leaves the scan, and that is a change
  await cli('drift', '--path', root, '--fail-on-change');
  await assert.rejects(
    cli('drift', root, '--production', '--fail-on-change'),
    (err: { code: number; stdout: string }) => {
      assert.equal(err.code, 1);
      assert.match(err.stdout, /^ {2}- baz:3\.0\.0 \(Apache-2\.0\)$/m);
      return true;
    },
  );
  const unknown = cli('drift', root, '--failOn', 'MIT');
  await assert.rejects(unknown, (err: { code: number; stderr: string }) => {
    assert.equal(err.code, 3);
    assert.match(err.stderr, /unknown option '--failOn'/);
    return true;
  });
});
