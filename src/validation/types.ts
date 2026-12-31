import type { NoticesSource } from '../core/notices/types';

export type ValidationSeverity = 'error' | 'warning';

export interface ValidationIssue {
  /** 1-based; null when the issue is not on one line */
  line: number | null;
  /** 1-based */
  column: number | null;
  /** A JSON pointer, or a locator such as `(section header)` for the text formats */
  path: string;
  message: string;
  suggestion: string;
  severity: ValidationSeverity;
}

export interface ValidationReport {
  valid: boolean;
  format: NoticesSource;
  /** What the input was checked against: an official JSON Schema, or this package's own rules */
  standard: string;
  issueCount: number;
  issues: ValidationIssue[];
}
