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
 * Builds an .xlsx workbook — one sheet, one row per component — with the basic
 * fields: package name, version, license, risk tier, author, and package URL. Works the
 * same regardless of which adapter (SPDX, CycloneDX, generate-license-file, Black Duck)
 * produced the document, since it operates on the normalized `NoticesDocument` model.
 * Returns the raw bytes; write them to disk in Node or wrap them in a Blob in the browser.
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
