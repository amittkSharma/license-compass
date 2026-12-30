import type { LicenseReport } from '../core/model';
import type { ReportMeta } from '../core/report-model';
import { renderCsvReport } from './csv';
import { renderHtmlReport } from './html';
import { renderJUnitReport } from './junit';
import { renderMarkdownReport } from './markdown';

/** Names accepted by `formats` / `--format` (`all` selects every one of them) */
export type FormatName = 'csv' | 'html' | 'junit' | 'markdown';

/** The older one-format-each options (`--isHtml`, ...), still accepted */
export type FormatFlag = 'isExcel' | 'isHtml' | 'isJunit' | 'isMarkdown';

export interface Format {
  /** The older option that also switches this format on */
  option: FormatFlag;
  /** Used in console messages and as the name accepted by `formats` / `--format` */
  label: FormatName;
  /** File extension of `npm_licenses.<extension>` */
  extension: string;
  render(report: LicenseReport, meta: ReportMeta): string;
}

/** The optional reports (JSON is always written). A new format is one renderer and one row here. */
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

/**
 * The optional reports to write: those switched on by an `isXxx` option or named in `formats`
 * (`all` = every entry of FORMATS, so a new format is included automatically).
 */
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
