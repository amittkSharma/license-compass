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

/** CSV has no header block, so the package manager is repeated on every row. */
export const CSV_PACKAGE_MANAGER_COLUMNS = ['package manager', 'package manager version'];

const CSV_COLUMNS = [...REPORT_FIELDS, ...CSV_PACKAGE_MANAGER_COLUMNS];

/**
 * RFC 4180 CSV with every value quoted and no line break after the last row: byte for byte what json2csv 5
 * wrote (test/csv-golden.test.ts).
 */
export function renderCsvReport(report: LicenseReport): string {
  const pm = report.license.packageManager;
  const pmColumns = [pm?.name ?? '', pm ? packageManagerVersion(pm) : ''].map(neutralizeFormula);
  const rows = Object.values(report.license.packages).map((entry) => [
    ...REPORT_FIELDS.map((field) => neutralizeFormula(String(entry[field] ?? ''))),
    ...pmColumns,
  ]);
  return stringify(rows, {
    header: true,
    columns: CSV_COLUMNS,
    quoted: true,
    quoted_empty: true,
    record_delimiter: '\n',
    eof: false,
  });
}
