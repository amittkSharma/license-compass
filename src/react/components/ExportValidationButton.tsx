import { useState } from 'react';
import type { ValidationReport } from '../../validation/types';
import { downloadBytes } from './ExportButton';

export interface ExportValidationButtonProps {
  report: ValidationReport;
  /** Defaults to "validation-report.xlsx". */
  filename?: string;
}

const LABELS = {
  idle: 'Export validation report',
  exporting: 'Exporting…',
  error: 'Export failed — retry',
};

/**
 * Downloads a validation report as an .xlsx file. The report writer is imported on click, so it stays
 * out of the main bundle.
 */
export function ExportValidationButton({ report, filename }: ExportValidationButtonProps) {
  const [status, setStatus] = useState<keyof typeof LABELS>('idle');

  async function handleClick() {
    setStatus('exporting');
    try {
      const { exportValidationReportToExcel } = await import('../../report');
      downloadBytes(
        await exportValidationReportToExcel(report),
        filename ?? 'validation-report.xlsx',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      );
      setStatus('idle');
    } catch (error) {
      console.error('foss-notices-viewer: validation report export failed', error);
      setStatus('error');
    }
  }

  return (
    <button
      type="button"
      className="fnv-export-button"
      onClick={handleClick}
      disabled={status === 'exporting'}
    >
      {LABELS[status]}
    </button>
  );
}
