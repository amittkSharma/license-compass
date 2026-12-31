import type { LicenseReport } from '../core/model';
import type { ReportMeta } from '../core/report-model';
import { renderCsvReport } from './csv';
import { renderHtmlReport } from './html';
import { renderJUnitReport } from './junit';
import { renderMarkdownReport } from './markdown';

/** A name accepted by `formats` and `--format`, besides `all`. */
export type FormatName = 'csv' | 'html' | 'junit' | 'markdown';

/** The single-format switches, such as `--isHtml`. */
export type FormatFlag = 'isExcel' | 'isHtml' | 'isJunit' | 'isMarkdown';

export interface Format {
  option: FormatFlag;
  /** Shown in console messages, and the name `formats` and `--format` accept */
  label: FormatName;
  /** As in `npm_licenses.<extension>` */
  extension: string;
  render(report: LicenseReport, meta: ReportMeta): string;
}

/** The optional reports; JSON is always written. */
export const FORMATS: Format[] = [
  { option: 'isExcel', label: 'csv', extension: 'csv', render: renderCsvReport },
  { option: 'isHtml', label: 'html', extension: 'html', render: renderHtmlReport },
  { option: 'isJunit', label: 'junit', extension: 'junit.xml', render: renderJUnitReport },
  { option: 'isMarkdown', label: 'markdown', extension: 'md', render: renderMarkdownReport },
];

export type FormatChoice = Partial<Record<FormatFlag, boolean>> & {
  /** `'all'`, a list, or the CLI's comma-separated text */
  formats?: 'all' | FormatName[] | string;
};

/** `html,csv` / `html;csv` / `['html', 'csv']` -> `['html', 'csv']` (lower-cased). */
const formatNames = (value: unknown): string[] =>
  (Array.isArray(value) ? value : typeof value === 'string' ? value.split(/[,;]/) : [])
    .map((name) => String(name).trim().toLowerCase())
    .filter(Boolean);

/** The optional reports switched on by an `isXxx` option or named in `formats`. */
export function selectFormats(choice: FormatChoice): Format[] {
  const requested = formatNames(choice.formats);
  const unknown = requested.filter(
    (name) => name !== 'all' && !FORMATS.some((f) => f.label === name),
  );
  if (unknown.length) {
    const valid = [...FORMATS.map((f) => f.label), 'all'].join(', ');
    throw new Error(
      `Unknown format ${unknown.map((n) => `"${n}"`).join(', ')}. Valid formats: ${valid}`,
    );
  }
  return FORMATS.filter(
    (f) => requested.includes('all') || requested.includes(f.label) || choice[f.option],
  );
}
