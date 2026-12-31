import { lineFinder } from './lineUtils';
import { splitWithOffsets } from './textBlocks';
import type { ValidationIssue, ValidationReport } from './types';

const SEPARATOR_LINE = /^-{5,}\s*$/gm;
const DEPENDENCY_LINE = /^\s*-\s+(.+)$/gm;
const DEPENDENCY_HAS_VERSION = /^.+@[^@]+$/;
const LICENSE_HEADING = /contains? the following license:/i;
// Repeated after the last separator, so the last block is often this banner alone.
const CREDIT_BANNER =
  /This file was generated with the generate-license-file npm package!\r?\nhttps:\/\/www\.npmjs\.com\/package\/generate-license-file/i;

const STANDARD =
  "This package's own structural rules for generate-license-file's output — the npm " +
  'package generate-license-file does not publish an official schema for this format.';

/**
 * Checks a generate-license-file text has the layout `parseGenerateLicenseFileText` reads: dashed
 * separators, and in each block `- name@version` lines above a "contains the following license:" heading.
 * The format has no published spec.
 */
export function validateGenerateLicenseFileText(input: string): ValidationReport {
  const issues: ValidationIssue[] = [];
  const blocks = splitWithOffsets(input, SEPARATOR_LINE).filter(
    (block) => block.text.trim().length > 0,
  );

  if (blocks.length === 0) {
    issues.push({
      line: 1,
      column: 1,
      path: '(document)',
      message:
        "No license blocks found — the file doesn't contain any '-----' separator lines, so it doesn't look like generate-license-file output.",
      suggestion:
        "Confirm this is the unmodified output of `generate-license-file` and that it wasn't truncated when copied.",
      severity: 'error',
    });
    return {
      valid: false,
      format: 'generate-license-file',
      standard: STANDARD,
      issueCount: 1,
      issues,
    };
  }

  const lineOf = lineFinder(input);
  for (const block of blocks) {
    if (block.text.replace(CREDIT_BANNER, '').trim().length === 0) continue;

    const leadingWhitespace = block.text.length - block.text.trimStart().length;
    const blockLine = lineOf(block.start + leadingWhitespace);
    const licenseHeadingMatch = LICENSE_HEADING.exec(block.text);

    if (!licenseHeadingMatch) {
      issues.push({
        line: blockLine,
        column: 1,
        path: '(block)',
        message: `The block starting around line ${blockLine} has no "...contains the following license:" heading.`,
        suggestion:
          'Every block needs a line like "left-pad contains the following license:" before its license text — check the block wasn\'t truncated.',
        severity: 'error',
      });
      continue;
    }

    const dependencySection = block.text.slice(0, licenseHeadingMatch.index);
    const dependencyMatches = [...dependencySection.matchAll(DEPENDENCY_LINE)];

    if (dependencyMatches.length === 0) {
      issues.push({
        line: blockLine,
        column: 1,
        path: '(block)',
        message: `The block starting around line ${blockLine} has a license heading but no "- name@version" dependency lines above it.`,
        suggestion:
          'Add at least one dependency line in the form "- package-name@1.2.3" before the license heading.',
        severity: 'error',
      });
      continue;
    }

    for (const dependencyMatch of dependencyMatches) {
      const entry = (dependencyMatch[1] ?? '').trim();
      if (!DEPENDENCY_HAS_VERSION.test(entry)) {
        issues.push({
          line: lineOf(block.start + (dependencyMatch.index ?? 0)),
          column: 1,
          path: '(dependency line)',
          message: `Dependency entry "${entry}" doesn't look like "name@version" — it will be parsed with an undefined version.`,
          suggestion: `Change it to "${entry}@<version>" if a version number is available.`,
          severity: 'warning',
        });
      }
    }
  }

  return {
    valid: issues.every((issue) => issue.severity !== 'error'),
    format: 'generate-license-file',
    standard: STANDARD,
    issueCount: issues.length,
    issues,
  };
}
