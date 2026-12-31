import { lineFinder } from './lineUtils';
import { splitWithOffsets } from './textBlocks';
import type { ValidationIssue, ValidationReport } from './types';

const DEFAULT_DELIMITER = /^={10,}\s*$/m;
const NAME_VERSION_LINE = /^(.+?)\s+([\w][\w.+-]*)$/;
const LICENSE_LINE = /^License:\s*(.+)$/im;
const COPYRIGHT_LINE = /^(copyright\s.+)$/im;

const STANDARD =
  "This package's own structural rules for Black Duck's plain-text Notices Report — Black " +
  'Duck does not publish an official schema for this format, and the layout varies by report ' +
  "template/version (see the README's Caveats section).";

export interface BlackDuckValidationOptions {
  /** The same `sectionDelimiter` given to `parseBlackDuckNotices`, if any */
  sectionDelimiter?: RegExp;
}

/**
 * Checks a Black Duck Notices Report has the layout `parseBlackDuckNotices` reads: divider lines, and a
 * `<name> <version>` line and a `License:` line in each component's header. Black Duck publishes no spec.
 */
export function validateBlackDuckNotices(
  input: string,
  options: BlackDuckValidationOptions = {},
): ValidationReport {
  const delimiter = options.sectionDelimiter ?? DEFAULT_DELIMITER;
  const issues: ValidationIssue[] = [];
  const parts = splitWithOffsets(input, delimiter).filter((part) => part.text.trim().length > 0);

  if (parts.length === 0) {
    issues.push({
      line: 1,
      column: 1,
      path: '(document)',
      message:
        "No section delimiter lines were found, so this doesn't look like a Black Duck Notices Report.",
      suggestion:
        "Confirm the export uses long '='-only divider lines between sections, or pass the matching `sectionDelimiter` to both the parser and this validator.",
      severity: 'error',
    });
    return { valid: false, format: 'black-duck', standard: STANDARD, issueCount: 1, issues };
  }

  const lineOf = lineFinder(input);
  let componentsFound = 0;
  for (let i = 0; i < parts.length; i += 1) {
    const header = parts[i];
    // a section without a License: line is a preamble or summary
    if (!LICENSE_LINE.test(header.text)) continue;

    componentsFound += 1;
    // the section starts with the line break that ended the divider: report the line after it
    const leadingWhitespace = header.text.length - header.text.trimStart().length;
    const headerLine = lineOf(header.start + leadingWhitespace);
    const nameVersionLine = header.text.trim().split(/\r?\n/)[0]?.trim() ?? '';

    if (!NAME_VERSION_LINE.exec(nameVersionLine)) {
      issues.push({
        line: headerLine,
        column: 1,
        path: '(section header)',
        message: `The section starting around line ${headerLine} has a "License:" line, but its first line ("${nameVersionLine}") doesn't match the expected "<name> <version>" shape.`,
        suggestion:
          'Make the section\'s first line "<component name> <version>" (e.g. "left-pad 1.3.0") — otherwise the whole line is used as the name and the version is left undefined.',
        // an error, not a warning: the component would get a garbled name and no version
        severity: 'error',
      });
    }

    const body = parts[i + 1]?.text ?? '';
    if (!COPYRIGHT_LINE.test(body)) {
      issues.push({
        line: headerLine,
        column: 1,
        path: '(section body)',
        message: `No "Copyright ..." line found in the section starting around line ${headerLine}.`,
        suggestion:
          'Add a line starting with "Copyright" in the section body if the source material has one — otherwise it will be omitted from the parsed output.',
        severity: 'warning',
      });
    }

    i += 1; // the body
  }

  if (componentsFound === 0) {
    issues.push({
      line: 1,
      column: 1,
      path: '(document)',
      message:
        'Sections were found, but none had a "License:" line, so no components could be parsed.',
      suggestion:
        'Check that each component section includes a line starting with "License:" (case-insensitive).',
      severity: 'error',
    });
  }

  return {
    valid: issues.every((issue) => issue.severity !== 'error'),
    format: 'black-duck',
    standard: STANDARD,
    issueCount: issues.length,
    issues,
  };
}
