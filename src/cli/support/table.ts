import { color } from './color';

const MAX_COLUMN_WIDTH = 48;

// Colour codes take no space on screen, so they are left out of the width.
// biome-ignore lint/suspicious/noControlCharactersInRegex: matching the ESC byte is the point.
const ANSI_PATTERN = /\x1b\[[0-9;]*m/g;
function visibleWidth(text: string): number {
  return text.replace(ANSI_PATTERN, '').length;
}

function truncate(text: string, width: number): string {
  return visibleWidth(text) > width ? `${text.slice(0, width - 1)}…` : text;
}

function pad(text: string, width: number): string {
  return text + ' '.repeat(Math.max(0, width - visibleWidth(text)));
}

/** A plain aligned text table. Columns are capped at `MAX_COLUMN_WIDTH` so one long value can't widen the whole table. */
export function renderTable(headers: string[], rows: string[][]): string {
  const widths = headers.map((header, i) => {
    let width = visibleWidth(header);
    for (const row of rows) width = Math.max(width, visibleWidth(row[i] ?? ''));
    return Math.min(MAX_COLUMN_WIDTH, width);
  });

  const renderRow = (cells: string[]) =>
    cells.map((cell, i) => pad(truncate(cell, widths[i] ?? 0), widths[i] ?? 0)).join('  ');

  return [
    color.bold(renderRow(headers)),
    color.dim(widths.map((w) => '-'.repeat(w)).join('  ')),
    ...rows.map(renderRow),
  ].join('\n');
}
