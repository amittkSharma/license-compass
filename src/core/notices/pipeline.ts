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

/** Used by `black-duck` only; the other formats ignore it. */
export interface FormatAdapterOptions {
  sectionDelimiter?: BlackDuckAdapterOptions['sectionDelimiter'];
}

export function parseByFormat(
  format: NoticesFileFormat,
  text: string,
  options: FormatAdapterOptions = {},
): NoticesDocument {
  // the JSON adapters check their own input, nesting depth included
  if (FORMAT_META[format].kind === 'text') checkInput(text, 'text');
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
 * Whether the text is JSON or plain text as the format expects, checked before the slower schema
 * validation. Picking the wrong format is the common mistake, and one message beats a wall of schema errors.
 */
export function checkFormatMatch(format: NoticesFileFormat, text: string): string | null {
  const meta = FORMAT_META[format];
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

  if (/^\s*[{[]/.test(text)) {
    return `${meta.label} expects a plain-text notices file, but this one looks like JSON. Did you mean SPDX or CycloneDX?`;
  }
  return null;
}
