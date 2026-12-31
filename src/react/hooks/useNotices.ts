import { useEffect, useMemo, useState } from 'react';
import { type GroupBy, queryNotices, type SortBy } from '../../core/notices/query';
import type { NoticesDocument, RiskTier } from '../../core/notices/types';

export type { GroupBy, NoticesGroup, SortBy } from '../../core/notices/query';

export interface UseNoticesOptions {
  licenseRiskMap?: Record<string, RiskTier>;
}

/**
 * The search, grouping, filter, sort and paging state behind `<NoticesViewer>`, for building your own UI.
 */
export function useNotices(document: NoticesDocument, options: UseNoticesOptions = {}) {
  const [search, setSearch] = useState('');
  const [groupBy, setGroupBy] = useState<GroupBy>('none');
  const [riskFilter, setRiskFilter] = useState<RiskTier | 'all'>('all');
  const [sortBy, setSortBy] = useState<SortBy>('name');
  const [page, setPage] = useState(1);

  const result = useMemo(
    () =>
      queryNotices(document, {
        search,
        groupBy,
        riskFilter,
        sortBy,
        licenseRiskMap: options.licenseRiskMap,
        page,
      }),
    [document, search, groupBy, riskFilter, sortBy, page, options.licenseRiskMap],
  );

  // Back to page 1 whenever the rows change, or the current page could be out of range.
  // biome-ignore lint/correctness/useExhaustiveDependencies: deps are reset triggers, not reads.
  useEffect(() => {
    setPage(1);
  }, [document, search, groupBy, riskFilter, sortBy]);

  return {
    search,
    setSearch,
    groupBy,
    setGroupBy,
    riskFilter,
    setRiskFilter,
    sortBy,
    setSortBy,
    total: result.total,
    filteredCount: result.filteredCount,
    groups: result.groups,
    page: result.page,
    setPage,
    pageCount: result.pageCount,
    pageSize: result.pageSize,
  };
}
