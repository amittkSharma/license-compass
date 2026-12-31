import { useMemo } from 'react';
import { diffNotices } from '../../core/notices/diff';
import type { NoticesDocument } from '../../core/notices/types';

/** `diffNotices`, memoised on the two documents. */
export function useNoticesDiff(before: NoticesDocument, after: NoticesDocument) {
  return useMemo(() => diffNotices(before, after), [before, after]);
}
