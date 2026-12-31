import type { ValidationReport } from '../../validation/types';
import { ExportValidationButton } from './ExportValidationButton';

export interface ValidationReportViewProps {
  report: ValidationReport;
}

/**
 * Shows a `ValidationReport` with each issue's location, message and suggested fix. It takes the report
 * as data, so a page that never validates doesn't bundle the validator.
 */
export function ValidationReportView({ report }: ValidationReportViewProps) {
  const errorCount = report.issues.filter((issue) => issue.severity === 'error').length;
  const warningCount = report.issues.filter((issue) => issue.severity === 'warning').length;

  return (
    <div className="fnv-validation">
      <div
        className={`fnv-validation__summary fnv-validation__summary--${report.valid ? 'valid' : 'invalid'}`}
      >
        <span className="fnv-validation__status">{report.valid ? '✓ Valid' : '✗ Invalid'}</span>
        <span className="fnv-validation__counts">
          {report.issueCount === 0
            ? 'No issues found.'
            : `${errorCount} error(s), ${warningCount} warning(s).`}
        </span>
      </div>
      <p className="fnv-validation__standard">Checked against: {report.standard}</p>
      <ExportValidationButton report={report} />
      {report.issues.length > 0 && (
        <ul className="fnv-validation__issues">
          {report.issues.map((issue, index) => (
            <li
              // biome-ignore lint/suspicious/noArrayIndexKey: two issues can share a place; the list never reorders
              key={`${issue.path}:${issue.line}:${issue.column}:${index}`}
              className={`fnv-validation__issue fnv-validation__issue--${issue.severity}`}
            >
              <div className="fnv-validation__issue-header">
                <span
                  className={`fnv-badge fnv-badge--${issue.severity === 'error' ? 'copyleft' : 'weak-copyleft'}`}
                >
                  {issue.severity}
                </span>
                <span className="fnv-validation__location">
                  {issue.line != null
                    ? `line ${issue.line}${issue.column != null ? `:${issue.column}` : ''}`
                    : issue.path}
                </span>
              </div>
              <p className="fnv-validation__message">{issue.message}</p>
              {issue.suggestion && (
                <p className="fnv-validation__suggestion">
                  <strong>Suggested fix:</strong> {issue.suggestion}
                </p>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
