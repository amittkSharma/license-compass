import type { NoticesExportRow } from '../core/notices/exportRows';
import { toExportRows } from '../core/notices/exportRows';
import type { NoticesDocument, RiskTier } from '../core/notices/types';
import { writeWorkbook } from './xlsx';

export interface ExportNoticesToExcelOptions {
  licenseRiskMap?: Record<string, RiskTier>;
  /** Defaults to "Notices". */
  sheetName?: string;
}

const COLUMNS: { header: string; key: keyof NoticesExportRow; width: number }[] = [
  { header: 'Package Name', key: 'name', width: 32 },
  { header: 'Version', key: 'version', width: 16 },
  { header: 'License', key: 'license', width: 32 },
  { header: 'Risk', key: 'risk', width: 16 },
  { header: 'Author', key: 'author', width: 28 },
  { header: 'Package URL', key: 'purl', width: 36 },
];

/**
 * Writes the components to a one-sheet .xlsx workbook: name, version, license, risk, author and package URL.
 * Returns the file's bytes, to write to disk or wrap in a Blob.
 */
export async function exportNoticesToExcel(
  document: NoticesDocument,
  options: ExportNoticesToExcelOptions = {},
): Promise<Uint8Array> {
  const rows = toExportRows(document, { licenseRiskMap: options.licenseRiskMap });
  return writeWorkbook([
    {
      name: options.sheetName ?? 'Notices',
      columns: COLUMNS,
      rows: rows.map((row) => COLUMNS.map((c) => row[c.key])),
    },
  ]);
}
