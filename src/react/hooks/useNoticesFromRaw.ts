import { useEffect, useState } from 'react';
import {
  checkFormatMatch,
  type NoticesFileFormat,
  parseByFormat,
} from '../../core/notices/pipeline';
import type { NoticesDocument } from '../../core/notices/types';
import type { ValidationReport } from '../../validation/types';

export type NoticesFromRawPhase = 'busy' | 'format-error' | 'schema-invalid' | 'valid' | 'error';

export interface NoticesFromRawState {
  phase: NoticesFromRawPhase;
  errorMessage: string | null;
  report: ValidationReport | null;
  document: NoticesDocument | null;
}

const BUSY: NoticesFromRawState = {
  phase: 'busy',
  errorMessage: null,
  report: null,
  document: null,
};

/** Checks the format, validates and parses raw notices text for `<NoticesViewer adapter>`. */
export function useNoticesFromRaw(format: NoticesFileFormat, raw: string): NoticesFromRawState {
  const [state, setState] = useState(BUSY);

  useEffect(() => {
    let cancelled = false;
    const settle = (next: Partial<NoticesFromRawState>) => {
      if (!cancelled) setState({ ...BUSY, ...next });
    };
    setState(BUSY);

    (async () => {
      try {
        const formatError = checkFormatMatch(format, raw);
        if (formatError) {
          settle({ phase: 'format-error', errorMessage: formatError });
          return;
        }

        // imported by package name so the bundler keeps it a separate chunk: validation carries
        // ~230 KB of JSON Schemas that a page which never validates shouldn't load (see tsup.config.ts)
        const { validateByFormat } = await import('license-compass/validation');
        const report = validateByFormat(format, raw);
        if (cancelled) return;

        if (!report.valid) {
          settle({ phase: 'schema-invalid', report });
          return;
        }
        settle({ phase: 'valid', report, document: parseByFormat(format, raw) });
      } catch (error) {
        settle({
          phase: 'error',
          errorMessage: error instanceof Error ? error.message : String(error),
        });
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [format, raw]);

  return state;
}
