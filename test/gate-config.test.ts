// license-compliance-gate's policy tests (test/policy.test.ts there), run against the translated
// compliance.config.json, plus the translation itself.
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { test } from 'vitest';
import { LicensePolicyError, run } from '../src/node';
import { loadConfig } from '../src/node/config';
import { translateGateConfig } from '../src/node/gate-config';
import { makeFixture, makeTree, patchPackage, recordingLog, writeJson } from './helpers';

/**
 * The fixture with @sc/bar (no LICENSE file to guess from) relicensed, and the gate's policy file next to
 * package.json. The scanner reports an id that isn't SPDX as UNKNOWN, so the tests use real ids that the
 * gate's default tiers let through.
 */
const projectWith = (license: string, policy?: object): string => {
  const root = makeFixture();
  patchPackage(root, '@sc/bar', { license });
  if (policy) writeJson(join(root, 'compliance.config.json'), policy);
  return root;
};

/** The packages that broke the policy, or [] when the run passed. */
const violationsOf = async (root: string, config: true | string = true): Promise<string[]> => {
  const { log } = recordingLog();
  try {
    await run({ path: root, config, outputDir: makeTree({}), licenseFiles: false }, log);
    return [];
  } catch (err) {
    if (!(err instanceof LicensePolicyError)) throw err;
    return err.violations.map((v) => `${v.package} ${v.licenses}`);
  }
};

const translate = (data: unknown) => translateGateConfig(data, 'compliance.config.json');

test('gate: flags a copyleft license under the default policy', async () => {
  assert.deepEqual(await violationsOf(projectWith('GPL-3.0-only', {})), [
    '@sc-bar:2.0.0 GPL-3.0-only',
  ]);
});

test('gate: does not flag a permissive license under the default policy', async () => {
  assert.deepEqual(await violationsOf(projectWith('MIT', {})), []);
});

test('gate: flags an explicitly disallowed license even if its risk tier would pass', async () => {
  const root = projectWith('WTFPL', {
    disallowedLicenses: ['WTFPL'],
  });
  assert.deepEqual(await violationsOf(root), ['@sc-bar:2.0.0 WTFPL']);
});

test('gate: a custom risk map can make an otherwise-passing license fail', async () => {
  const root = projectWith('Artistic-2.0', {
    licenseRiskMap: { 'Artistic-2.0': 'proprietary' },
    disallowedRiskTiers: ['copyleft', 'proprietary'],
  });
  assert.deepEqual(await violationsOf(root), ['@sc-bar:2.0.0 Artistic-2.0']);
});

test('gate: an explicit config file wins over the project folder', async () => {
  const root = projectWith('GPL-3.0-only', {});
  const explicit = writeJson(join(makeTree({}), 'policy.json'), {
    disallowedRiskTiers: ['unknown'],
  });
  assert.deepEqual(await violationsOf(root, explicit), []);
});

test("gate: the project's own compliance.config.json is used when present", () => {
  const root = projectWith('MIT', { disallowedLicenses: ['MIT'] });
  const config = loadConfig(root, true);
  assert.equal(config?.label, 'compliance.config.json');
  assert.deepEqual(config?.options, { failOn: ['MIT', '@strong-copyleft'] });
});

test("gate: a typo'd key is rejected instead of falling back to the default", () => {
  assert.throws(
    () => translate({ disallowedRiskTier: ['copyleft'] }),
    /compliance\.config\.json: unknown key\(s\) "disallowedRiskTier"/,
  );
});

test('gate: a field of the wrong type is rejected', () => {
  assert.throws(
    () => translate({ disallowedLicenses: 'GPL-3.0' }),
    /"disallowedLicenses" must be an array/,
  );
  assert.throws(
    () => translate({ disallowedRiskTiers: ['copyleftt'] }),
    /unknown risk tier "copyleftt"/,
  );
  assert.throws(() => translate({ licenseRiskMap: [] }), /"licenseRiskMap" must be an object/);
});

test('gate: a valid config with only known keys is accepted', () => {
  assert.deepEqual(translate({ disallowedRiskTiers: ['copyleft', 'weak-copyleft'] }), {
    options: { failOn: ['@strong-copyleft', '@weak-copyleft'] },
    differences: [],
  });
});

test('gate: without a policy file nothing is checked', async () => {
  assert.equal(loadConfig(projectWith('GPL-3.0-only'), true), undefined);
  assert.deepEqual(await violationsOf(projectWith('GPL-3.0-only')), []);
});

test('translation: what cannot be expressed is named, and never loosens the check', async () => {
  // the gate's own example policy rates a dual-licensed expression as permissive
  const policy = {
    licenseRiskMap: { '(MIT OR GPL-3.0-or-later)': 'permissive', 'LGPL-3.0': 'copyleft' },
  };
  const { options, differences } = translate(policy);
  assert.deepEqual(options, { failOn: ['@strong-copyleft', 'LGPL-3.0'] });
  assert.deepEqual(differences, [
    'licenseRiskMap "(MIT OR GPL-3.0-or-later)": "permissive" is dropped; the license is checked as itself',
  ]);
  assert.match(translate({ disallowedRiskTiers: ['unknown'] }).differences[0], /did not recognise/);
  // the dropped rating is stricter: the GPL half of the expression still fails
  const root = projectWith('(MIT OR GPL-3.0-or-later)', policy);
  assert.deepEqual(await violationsOf(root), ['@sc-bar:2.0.0 MIT OR GPL-3.0-or-later']);
});

test('translation: the run prints the license-compass config to use instead', async () => {
  const root = projectWith('MIT', {
    disallowedRiskTiers: ['copyleft'],
    disallowedLicenses: ['WTFPL'],
  });
  const { warn, log } = recordingLog();
  await run({ path: root, config: true, outputDir: makeTree({}), licenseFiles: false }, log);
  assert.deepEqual(warn, [
    `Notice: compliance.config.json is license-compliance-gate's policy, read as {"failOn":["WTFPL","@strong-copyleft"]}; put that in license-compass.json instead`,
  ]);
});

test('translation: a gate policy next to a license-compass config is an error', () => {
  const root = projectWith('MIT', {});
  writeJson(join(root, 'license-compass.json'), { onlyAllow: ['MIT'] });
  assert.throws(() => loadConfig(root, true), /more than one config/);
});
