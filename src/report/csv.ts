import { stringify } from 'csv-stringify/sync';
import type { LicenseReport } from '../core/model';
import { packageManagerVersion } from '../core/package-manager';
import { REPORT_FIELDS } from '../core/report-model';

/** A flattened scoped package name such as `@babel-core`: harmless, and common, so it is left alone. */
const SCOPED_NAME = /^@[\w.~-]+-[\w.~-]+$/;

/**
 * Spreadsheets run a cell that starts with `= + - @` (or a tab / carriage return) as a formula, and package
 * metadata is written by whoever publishes the package. A leading `'` makes the cell plain text.
 */
export const neutralizeFormula = (value: string): string =>
  /^[=+\-@\t\r]/.test(value) && !SCOPED_NAME.test(value) ? `'${value}` : value;

/** A flat file has no header to put it in, so the package manager is two extra columns on every row. */
export const CSV_PACKAGE_MANAGER_COLUMNS = ['package manager', 'package manager version'];

const CSV_COLUMNS = [...REPORT_FIELDS, ...CSV_PACKAGE_MANAGER_COLUMNS];

/**
 * RFC 4180 CSV: a header row, then one row per package with every value quoted (`"` doubled inside) and rows
 * separated by `\n`, with no line break after the last row. This is byte for byte what npm-license-tracker
 * wrote with json2csv 5; test/csv-golden.test.ts holds the proof.
 */
export function renderCsvReport(report: LicenseReport): string {
  const pm = report.license.packageManager;
  const rows = Object.values(report.license.packages).map((entry) => {
    const row: Record<string, unknown> = {
      ...entry,
      'package manager': pm?.name ?? '',
      'package manager version': pm ? packageManagerVersion(pm) : '',
    };
    return CSV_COLUMNS.map((column) => neutralizeFormula(String(row[column] ?? '')));
  });
  return stringify(rows, {
    header: true,
    columns: CSV_COLUMNS,
    quoted: true,
    quoted_empty: true,
    record_delimiter: '\n',
    eof: false,
  });
}
