import type { ValidationReport } from '../validation/types';
import { writeWorkbook } from './xlsx';

export interface ExportValidationReportToExcelOptions {
  /** Defaults to "Summary". */
  summarySheetName?: string;
  /** Defaults to "Issues". */
  issuesSheetName?: string;
}

const ISSUE_COLUMNS = [
  { header: 'Severity', key: 'severity', width: 12 },
  { header: 'Line', key: 'line', width: 10 },
  { header: 'Column', key: 'column', width: 10 },
  { header: 'Path', key: 'path', width: 32 },
  { header: 'Message', key: 'message', width: 48 },
  { header: 'Suggestion', key: 'suggestion', width: 48 },
];

/**
 * Builds an .xlsx workbook for a `ValidationReport`: a "Summary" sheet (format checked,
 * standard, valid/invalid, error/warning counts) and an "Issues" sheet — one row per
 * `ValidationIssue`, in the order the validator reported them. Returns the raw bytes;
 * write them to disk in Node or wrap them in a Blob in the browser.
 */
export async function exportValidationReportToExcel(
  report: ValidationReport,
  options: ExportValidationReportToExcelOptions = {},
): Promise<Uint8Array> {
  const errorCount = report.issues.filter((issue) => issue.severity === 'error').length;
  const warningCount = report.issues.filter((issue) => issue.severity === 'warning').length;

  return writeWorkbook([
    {
      name: options.summarySheetName ?? 'Summary',
      columns: [
        { header: 'Field', width: 20 },
        { header: 'Value', width: 32 },
      ],
      rows: [
        ['Format', report.format],
        ['Standard', report.standard],
        ['Result', report.valid ? 'Valid' : 'Invalid'],
        ['Total issues', report.issueCount],
        ['Errors', errorCount],
        ['Warnings', warningCount],
      ],
    },
    {
      name: options.issuesSheetName ?? 'Issues',
      columns: ISSUE_COLUMNS,
      rows: report.issues.map((issue) => [
        issue.severity,
        issue.line ?? undefined,
        issue.column ?? undefined,
        issue.path,
        issue.message,
        issue.suggestion,
      ]),
    },
  ]);
}
