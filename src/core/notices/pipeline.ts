import {
  type BlackDuckAdapterOptions,
  parseBlackDuckNotices,
  parseCycloneDxBom,
  parseGenerateLicenseFileText,
  parseLicenseCompassReport,
  parseSpdxDocument,
} from './adapters';
import { checkInput, inputProblem } from './input';
import type { NoticesDocument, NoticesSource } from './types';

export type NoticesFileFormat = Exclude<NoticesSource, 'unknown'>;

export interface NoticesFormatMeta {
  label: string;
  kind: 'json' | 'text';
}

export const FORMAT_META: Record<NoticesFileFormat, NoticesFormatMeta> = {
  spdx: { label: 'SPDX', kind: 'json' },
  cyclonedx: { label: 'CycloneDX', kind: 'json' },
  'generate-license-file': { label: 'generate-license-file', kind: 'text' },
  'black-duck': { label: 'Black Duck Notices Report', kind: 'text' },
  'license-compass': { label: 'license-compass report (npm_licenses.json)', kind: 'json' },
};

export const FORMAT_IDS: NoticesFileFormat[] = [
  'spdx',
  'cyclonedx',
  'generate-license-file',
  'black-duck',
  'license-compass',
];

/**
 * Only meaningful for `"black-duck"` — silently ignored by the other formats, which
 * have no equivalent override.
 */
export interface FormatAdapterOptions {
  sectionDelimiter?: BlackDuckAdapterOptions['sectionDelimiter'];
}

export function parseByFormat(
  format: NoticesFileFormat,
  text: string,
  options: FormatAdapterOptions = {},
): NoticesDocument {
  checkInput(text, FORMAT_META[format].kind);
  switch (format) {
    case 'spdx':
      return parseSpdxDocument(text);
    case 'cyclonedx':
      return parseCycloneDxBom(text);
    case 'generate-license-file':
      return parseGenerateLicenseFileText(text);
    case 'black-duck':
      return parseBlackDuckNotices(text, { sectionDelimiter: options.sectionDelimiter });
    case 'license-compass':
      return parseLicenseCompassReport(text);
  }
}

/**
 * Checks the input's content shape against what the selected format expects — SPDX/CycloneDX
 * are JSON, generate-license-file/Black Duck are plain text — before running the (much more
 * expensive) full schema validation. Catches the most common mistake (wrong format selected
 * for the content in hand) with an immediate, specific message instead of a wall of schema
 * errors.
 */
export function checkFormatMatch(format: NoticesFileFormat, text: string): string | null {
  const meta = FORMAT_META[format];
  const looksLikeJson = /^\s*[{[]/.test(text);
  const problem = inputProblem(text, meta.kind);
  if (problem) return problem;

  if (meta.kind === 'json') {
    try {
      JSON.parse(text);
      return null;
    } catch {
      return `${meta.label} files must be valid JSON, but this file doesn't parse as JSON. Double-check you selected the right format.`;
    }
  }

  if (looksLikeJson) {
    return `${meta.label} expects a plain-text notices file, but this one looks like JSON. Did you mean SPDX or CycloneDX?`;
  }

  return null;
}
