import { type LicenseReport, NO_INFO_FOUND, type PackageEntry } from '../../model';
import { parseJsonInput } from '../input';
import type { Component, NoticesDocument } from '../types';

const given = (value: string | undefined): string | undefined =>
  value && value !== NO_INFO_FOUND ? value : undefined;

function toComponent(entry: PackageEntry): Component {
  const licenses = given(entry.licenses);
  return {
    // scoped names are flattened in the report (`@scope-name`); the report's own form is kept
    name: entry['package name'],
    version: given(entry['package version']),
    homepage: given(entry['download url']),
    author: given(entry.publisher),
    dependencyType: entry.dependencyType,
    licenses: licenses ? [{ id: licenses, name: licenses }] : [],
    copyrights: [],
  };
}

/**
 * The JSON report of a license-compass (or npm-license-tracker) scan, `npm_licenses.json`, as a notices
 * document. The report has no copyright lines or license texts, so those stay empty.
 */
export function parseLicenseCompassReport(input: string | LicenseReport): NoticesDocument {
  const report = (typeof input === 'string' ? parseJsonInput(input) : input) as LicenseReport;
  const path = report.license.path;
  return {
    source: 'license-compass',
    // the folder name, from a path written on any OS
    project: { name: path.split(/[\\/]/).filter(Boolean).pop() },
    components: Object.values(report.license.packages).map(toComponent),
  };
}
