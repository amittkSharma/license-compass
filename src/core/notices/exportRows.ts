import { classifyComponentRisk, RISK_LABELS } from './risk';
import type { NoticesDocument, RiskTier } from './types';

const NO_INFO = 'No information';

export interface NoticesExportRow {
  name: string;
  version: string;
  license: string;
  risk: string;
  author: string;
  purl: string;
}

export interface ToExportRowsOptions {
  licenseRiskMap?: Record<string, RiskTier>;
}

/** One row per component for the Excel export; several licenses are joined with `; `. */
export function toExportRows(
  document: NoticesDocument,
  options: ToExportRowsOptions = {},
): NoticesExportRow[] {
  return document.components.map((component) => {
    const license =
      component.licenses.length > 0
        ? component.licenses.map((l) => l.name || l.id || NO_INFO).join('; ')
        : NO_INFO;
    return {
      name: component.name || NO_INFO,
      version: component.version || NO_INFO,
      license,
      risk: RISK_LABELS[classifyComponentRisk(component, options.licenseRiskMap)],
      author: component.author || NO_INFO,
      purl: component.purl || NO_INFO,
    };
  });
}
