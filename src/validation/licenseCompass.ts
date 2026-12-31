import { type Pointers, parse as parseWithSourceMap } from 'json-source-map';
import type { ValidationIssue, ValidationReport } from './types';

const STANDARD =
  "license-compass's own report format (npm_licenses.json, also written by npm-license-tracker)";

/** The fields every package in the report has, as text. */
const REQUIRED = ['package name', 'package version', 'licenses', 'dependencyType'] as const;

/**
 * Checks a scan report has what the viewer reads: `license.path`, and a `license.packages` object whose
 * entries carry a name, version, licenses and dependency type. Every problem is reported, with its line.
 */
export function validateLicenseCompassReport(input: string): ValidationReport {
  const issues: ValidationIssue[] = [];
  const report = (valid: boolean): ValidationReport => ({
    valid,
    format: 'license-compass',
    standard: STANDARD,
    issueCount: issues.length,
    issues,
  });

  let data: unknown;
  let pointers: Pointers = {};
  try {
    ({ data, pointers } = parseWithSourceMap(input));
  } catch (err) {
    issues.push({
      line: 1,
      column: 1,
      path: '(document)',
      message: `Not valid JSON: ${(err as Error).message}`,
      suggestion: 'Use the npm_licenses.json a scan wrote, unchanged.',
      severity: 'error',
    });
    return report(false);
  }
  const at = (path: string) => {
    const place = pointers[path]?.value ?? pointers[path.slice(0, path.lastIndexOf('/'))]?.value;
    return { line: place ? place.line + 1 : null, column: place ? place.column + 1 : null };
  };
  const problem = (path: string, message: string, suggestion: string) =>
    issues.push({
      ...at(path),
      path: path || '(document)',
      message,
      suggestion,
      severity: 'error',
    });

  const license = (data as { license?: { path?: unknown; packages?: unknown } } | null)?.license;
  if (typeof license?.path !== 'string') {
    problem(
      '/license/path',
      'license.path is missing',
      'A scan report names the scanned folder in license.path.',
    );
  }
  const packages = license?.packages;
  if (typeof packages !== 'object' || packages === null || Array.isArray(packages)) {
    problem(
      '/license/packages',
      'license.packages must be an object keyed by "name:version"',
      'Check this is the JSON report of a scan (npm_licenses.json), not another file.',
    );
    return report(false);
  }
  for (const [key, entry] of Object.entries(packages)) {
    const path = `/license/packages/${key.replace(/~/g, '~0').replace(/\//g, '~1')}`;
    for (const field of REQUIRED) {
      if (typeof (entry as Record<string, unknown> | null)?.[field] !== 'string') {
        problem(
          `${path}/${field}`,
          `"${key}" has no "${field}"`,
          'Write the report again with a scan.',
        );
      }
    }
  }
  return report(issues.length === 0);
}
