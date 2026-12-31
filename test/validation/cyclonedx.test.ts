import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { validateCycloneDxBom } from '../../src/validation/cyclonedx';

const read = (name: string) =>
  readFileSync(path.resolve(process.cwd(), 'test/fixtures/notices', name), 'utf-8');

describe('validateCycloneDxBom', () => {
  it('reports no issues for a BOM satisfying the official CycloneDX 1.5 schema', () => {
    const report = validateCycloneDxBom(read('cyclonedx-sample.json'));
    expect(report.valid).toBe(true);
    expect(report.issueCount).toBe(0);
    expect(report.format).toBe('cyclonedx');
    expect(report.standard).toContain('CycloneDX 1.5');
  });

  it('collects every schema violation in one pass, not just the first', () => {
    const report = validateCycloneDxBom(read('cyclonedx-invalid-sample.json'));
    expect(report.valid).toBe(false);
    expect(report.issueCount).toBeGreaterThan(1);

    const missingVersion = report.issues.find(
      (issue) => issue.message.includes("'version'") && issue.path === '/',
    );
    expect(missingVersion?.line).toBe(1);

    const missingName = report.issues.find(
      (issue) => issue.path === '/components/1' && issue.message.includes("'name'"),
    );
    expect(missingName).toBeDefined();
  });

  it('validates a 1.6 BOM against the CycloneDX 1.6 schema', () => {
    const report = validateCycloneDxBom(read('cyclonedx-1.6-sample.json'));
    expect(report.issues).toEqual([]);
    expect(report.standard).toContain('CycloneDX 1.6');
  });

  it('picks the schema by specVersion, so a 1.6-only field fails a file that claims 1.5', () => {
    const bom = JSON.parse(read('cyclonedx-1.6-sample.json'));
    delete bom.$schema;
    bom.specVersion = '1.5';
    const report = validateCycloneDxBom(bom);
    expect(report.standard).toContain('CycloneDX 1.5');
    expect(
      report.issues.some(
        (issue) => issue.path === '/metadata' && issue.suggestion.includes('"manufacturer"'),
      ),
    ).toBe(true);
  });

  it('reports violations in a 1.6 BOM', () => {
    const bom = JSON.parse(read('cyclonedx-1.6-sample.json'));
    delete bom.components[0].name;
    const report = validateCycloneDxBom(JSON.stringify(bom, null, 2));
    expect(report.valid).toBe(false);
    expect(
      report.issues.some(
        (issue) => issue.path === '/components/0' && issue.message.includes("'name'"),
      ),
    ).toBe(true);
  });

  it('resolves the split spdx/jsf schema files referenced by the BOM schema', () => {
    // If `extraSchemas` weren't wired up, ajv.compile would throw before this ever ran.
    const report = validateCycloneDxBom(read('cyclonedx-sample.json'));
    expect(report).toBeDefined();
  });
});
