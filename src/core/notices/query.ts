import { classifyComponentRisk } from './risk';
import type { Component, NoticesDocument, RiskTier } from './types';

export type GroupBy = 'none' | 'license' | 'risk';
export type SortBy = 'name' | 'license';

export const DEFAULT_PAGE_SIZE = 25;

export interface NoticesGroup {
  key: string;
  components: Component[];
}

export interface QueryNoticesOptions {
  search?: string;
  groupBy?: GroupBy;
  riskFilter?: RiskTier | 'all';
  sortBy?: SortBy;
  licenseRiskMap?: Record<string, RiskTier>;
  /** 1-based, clamped into range */
  page?: number;
  /** Defaults to 25, as in `<NoticesViewer>` */
  pageSize?: number;
}

export interface QueryNoticesResult {
  total: number;
  filteredCount: number;
  groups: NoticesGroup[];
  page: number;
  pageCount: number;
  pageSize: number;
}

function licenseKey(component: Component): string {
  return component.licenses[0]?.name || component.licenses[0]?.id || '';
}

function groupInto(
  scored: { component: Component; risk: RiskTier }[],
  groupBy: GroupBy,
): NoticesGroup[] {
  const buckets = new Map<string, Component[]>();
  for (const { component, risk } of scored) {
    let keys: string[];
    if (groupBy === 'risk') keys = [risk];
    else if (component.licenses.length) keys = component.licenses.map((l) => l.id);
    else keys = ['Unknown License'];
    for (const key of keys) {
      const bucket = buckets.get(key);
      if (bucket) bucket.push(component);
      else buckets.set(key, [component]);
    }
  }
  return [...buckets.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, components]) => ({ key, components }));
}

/**
 * Searches, filters by risk, sorts, groups and pages a notices document. `useNotices` and the CLI both
 * call it, so the viewer and the CLI list the same components.
 */
export function queryNotices(
  document: NoticesDocument,
  options: QueryNoticesOptions = {},
): QueryNoticesResult {
  const {
    search = '',
    groupBy = 'none',
    riskFilter = 'all',
    sortBy = 'name',
    licenseRiskMap,
    page = 1,
    pageSize = DEFAULT_PAGE_SIZE,
  } = options;

  const withRisk = document.components.map((component) => ({
    component,
    risk: classifyComponentRisk(component, licenseRiskMap),
  }));

  const query = search.trim().toLowerCase();
  const filtered = withRisk.filter(({ component, risk }) => {
    if (riskFilter !== 'all' && risk !== riskFilter) return false;
    if (!query) return true;
    const haystack = [
      component.name,
      component.version,
      component.author,
      component.purl,
      ...component.licenses.map((l) => l.id),
    ]
      .filter(Boolean)
      .join(' ')
      .toLowerCase();
    return haystack.includes(query);
  });

  filtered.sort((a, b) => {
    if (sortBy === 'license') {
      const cmp = licenseKey(a.component).localeCompare(licenseKey(b.component));
      if (cmp !== 0) return cmp;
    }
    return a.component.name.localeCompare(b.component.name);
  });

  const groups: NoticesGroup[] =
    groupBy === 'none'
      ? [{ key: 'all', components: filtered.map((f) => f.component) }]
      : groupInto(filtered, groupBy);

  // pages count rows, not components: a dual-licensed component grouped by license is a row in each group
  const flatRows = groups.flatMap((group) =>
    group.components.map((component) => ({ key: group.key, component })),
  );
  const pageCount = Math.max(1, Math.ceil(flatRows.length / pageSize));
  const currentPage = Math.min(Math.max(1, page), pageCount);

  const start = (currentPage - 1) * pageSize;
  const pageGroups = new Map<string, Component[]>();
  for (const { key, component } of flatRows.slice(start, start + pageSize)) {
    const bucket = pageGroups.get(key);
    if (bucket) bucket.push(component);
    else pageGroups.set(key, [component]);
  }

  return {
    total: document.components.length,
    filteredCount: filtered.length,
    groups: [...pageGroups].map(([key, components]) => ({ key, components })),
    page: currentPage,
    pageCount,
    pageSize,
  };
}
