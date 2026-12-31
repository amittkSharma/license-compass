import { toExportRows } from '../core/notices/exportRows';
import type { NoticesDocument, RiskTier } from '../core/notices/types';

export interface ExportNoticesToJsonOptions {
  licenseRiskMap?: Record<string, RiskTier>;
}

/** The rows `exportNoticesToExcel` writes, as indented JSON bytes. */
export function exportNoticesToJson(
  document: NoticesDocument,
  options: ExportNoticesToJsonOptions = {},
): Uint8Array {
  const rows = toExportRows(document, { licenseRiskMap: options.licenseRiskMap });
  return new TextEncoder().encode(JSON.stringify(rows, null, 2));
}
