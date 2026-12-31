import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseByFormat } from '../../../src/core/notices/pipeline';
import { run } from '../../../src/node';
import { validateByFormat } from '../../../src/validation/byFormat';
import { makeFixture, makeTree } from '../../helpers';

const scanFixture = readFileSync('test/fixtures/notices/license-compass-scan.json', 'utf8');

describe('license-compass report adapter', () => {
  it('reads every package, leaving out what the report marks as not found', () => {
    const document = parseByFormat('license-compass', scanFixture);
    expect(document.source).toBe('license-compass');
    expect(document.project).toEqual({ name: 'fx' });
    expect(document.components.map((c) => `${c.name}@${c.version}`)).toEqual([
      '@sc-bar@2.0.0',
      'baz@3.0.0',
      'foo@1.0.0',
      'foo@2.0.0',
    ]);
    const [bar, baz] = document.components;
    expect(bar).toMatchObject({
      homepage: 'https://github.com/acme/bar',
      author: 'acme',
      dependencyType: 'direct',
      licenses: [{ id: 'ISC', name: 'ISC' }],
    });
    // "No information found" is no value, not a value
    expect(baz.homepage).toBeUndefined();
    expect(baz.author).toBeUndefined();
  });

  it('validates a report, and names each package that lacks a field', () => {
    expect(validateByFormat('license-compass', scanFixture)).toMatchObject({
      valid: true,
      issueCount: 0,
    });
    const broken = JSON.stringify(
      { license: { path: '/p', packages: { 'a/b:1.0.0': { 'package name': 'a-b' } } } },
      null,
      2,
    );
    const report = validateByFormat('license-compass', broken);
    expect(report.valid).toBe(false);
    expect(report.issues.map((i) => [i.path, i.line])).toEqual([
      ['/license/packages/a~1b:1.0.0/package version', 5],
      ['/license/packages/a~1b:1.0.0/licenses', 5],
      ['/license/packages/a~1b:1.0.0/dependencyType', 5],
    ]);
    expect(
      validateByFormat('license-compass', '{"spdxVersion": "SPDX-2.3"}').issues[1].message,
    ).toMatch(/license\.packages must be an object/);
  });

  it('reads what a scan writes today (a guard against the report and the reader drifting apart)', async () => {
    const { outputFolder } = await run(
      { path: makeFixture(), outputDir: makeTree({}), licenseFiles: false },
      { info: () => {}, warn: () => {} },
    );
    const written = readFileSync(join(outputFolder, 'npm_licenses.json'), 'utf8');
    expect(validateByFormat('license-compass', written).issues).toEqual([]);
    expect(parseByFormat('license-compass', written).components).toHaveLength(4);
  });
});
