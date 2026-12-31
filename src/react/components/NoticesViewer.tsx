import { useState } from 'react';
import type { NoticesFileFormat } from '../../core/notices/pipeline';
import { RISK_LABELS } from '../../core/notices/risk';
import type { NoticesDocument, RiskTier } from '../../core/notices/types';
import { type GroupBy, type SortBy, useNotices } from '../hooks/useNotices';
import { useNoticesFromRaw } from '../hooks/useNoticesFromRaw';
import { ComponentList } from './ComponentList';
import type { ComponentRowViewMode } from './ComponentRow';
import { ExportButton } from './ExportButton';
import { ProjectHeader } from './ProjectHeader';
import { SearchBar } from './SearchBar';
import { SummaryHeader } from './SummaryHeader';
import { ValidationReportView } from './ValidationReportView';

interface NoticesViewerCommonProps {
  licenseRiskMap?: Record<string, RiskTier>;
  virtualized?: boolean;
  /**
   * `detail` (default) rows expand on click; `summary` rows show only their header. On its own this is
   * the initial value of the "View" select; with `onViewModeChange` it controls the select.
   */
  viewMode?: ComponentRowViewMode;
  /** Called when the "View" select changes. */
  onViewModeChange?: (viewMode: ComponentRowViewMode) => void;
}

export type NoticesViewerProps =
  | (NoticesViewerCommonProps & {
      document: NoticesDocument;
      adapter?: undefined;
    })
  | (NoticesViewerCommonProps & {
      /**
       * Makes `document` the file's raw text, which the viewer validates and parses itself. If it is
       * invalid, the validation report is shown instead of the list.
       */
      adapter: NoticesFileFormat;
      document: string;
    });

/** Searchable, filterable list of a notices document's components, with export. */
export function NoticesViewer(props: NoticesViewerProps) {
  if (props.adapter) {
    const { document, ...rest } = props;
    return <RawNoticesViewer {...rest} raw={document} />;
  }
  return <ParsedNoticesViewer {...props} />;
}

interface RawNoticesViewerProps extends NoticesViewerCommonProps {
  adapter: NoticesFileFormat;
  raw: string;
}

function RawNoticesViewer({
  adapter,
  raw,
  licenseRiskMap,
  virtualized,
  viewMode,
  onViewModeChange,
}: RawNoticesViewerProps) {
  const { phase, errorMessage, report, document } = useNoticesFromRaw(adapter, raw);

  if (phase === 'busy') {
    return <p className="fnv-viewer__status">Validating…</p>;
  }

  if (phase === 'format-error' || phase === 'error') {
    return (
      <p className="fnv-viewer__error" role="alert">
        {errorMessage}
      </p>
    );
  }

  if (phase === 'schema-invalid') {
    return report ? <ValidationReportView report={report} /> : null;
  }

  if (!document) {
    return null;
  }

  return (
    <>
      {report && report.issueCount > 0 && (
        <details className="fnv-viewer__validation">
          <summary>Schema validation: ✓ valid, {report.issueCount} warning(s)</summary>
          <ValidationReportView report={report} />
        </details>
      )}
      <ParsedNoticesViewer
        document={document}
        licenseRiskMap={licenseRiskMap}
        virtualized={virtualized}
        viewMode={viewMode}
        onViewModeChange={onViewModeChange}
      />
    </>
  );
}

interface ParsedNoticesViewerProps extends NoticesViewerCommonProps {
  document: NoticesDocument;
}

function ParsedNoticesViewer({
  document,
  licenseRiskMap,
  virtualized,
  viewMode: viewModeProp,
  onViewModeChange,
}: ParsedNoticesViewerProps) {
  const {
    search,
    setSearch,
    groupBy,
    setGroupBy,
    riskFilter,
    setRiskFilter,
    sortBy,
    setSortBy,
    groups,
    total,
    filteredCount,
    page,
    setPage,
    pageCount,
  } = useNotices(document, { licenseRiskMap });
  // with onViewModeChange the caller owns the view mode; without it the prop is only the initial value
  const [internalViewMode, setInternalViewMode] = useState<ComponentRowViewMode>(
    viewModeProp ?? 'detail',
  );
  const viewMode = onViewModeChange !== undefined ? (viewModeProp ?? 'detail') : internalViewMode;

  function handleViewModeChange(next: ComponentRowViewMode) {
    setInternalViewMode(next);
    onViewModeChange?.(next);
  }

  const riskCounts =
    groupBy === 'risk'
      ? Object.fromEntries(groups.map((group) => [group.key, group.components.length]))
      : {};

  return (
    <div className="fnv-viewer">
      <ProjectHeader
        project={document.project}
        source={document.source}
        generatedAt={document.generatedAt}
      />
      <SummaryHeader total={total} filteredCount={filteredCount} riskCounts={riskCounts} />
      <div className="fnv-toolbar">
        <SearchBar value={search} onChange={setSearch} />
        <select
          value={groupBy}
          onChange={(event) => setGroupBy(event.target.value as GroupBy)}
          aria-label="Group by"
        >
          <option value="none">No grouping</option>
          <option value="license">Group by license</option>
          <option value="risk">Group by risk</option>
        </select>
        <select
          value={riskFilter}
          onChange={(event) => setRiskFilter(event.target.value as RiskTier | 'all')}
          aria-label="Filter by risk"
        >
          <option value="all">All risk levels</option>
          {(Object.keys(RISK_LABELS) as RiskTier[]).map((risk) => (
            <option key={risk} value={risk}>
              {RISK_LABELS[risk]}
            </option>
          ))}
        </select>
        <select
          value={sortBy}
          onChange={(event) => setSortBy(event.target.value as SortBy)}
          aria-label="Sort by"
        >
          <option value="name">Sort by name</option>
          <option value="license">Sort by license</option>
        </select>
        <select
          value={viewMode}
          onChange={(event) => handleViewModeChange(event.target.value as ComponentRowViewMode)}
          aria-label="View"
        >
          <option value="detail">Detail view</option>
          <option value="summary">Summary view</option>
        </select>
        <ExportButton document={document} licenseRiskMap={licenseRiskMap} />
      </div>
      {groups.map((group) => (
        <section key={group.key} className="fnv-group">
          {groupBy !== 'none' && (
            <h3 className="fnv-group__title">
              {group.key} ({group.components.length})
            </h3>
          )}
          <ComponentList
            components={group.components}
            licenseRiskMap={licenseRiskMap}
            virtualized={virtualized}
            viewMode={viewMode}
            source={document.source}
          />
        </section>
      ))}
      {pageCount > 1 && (
        <nav className="fnv-pagination" aria-label="Pagination">
          <button
            type="button"
            onClick={() => setPage(page - 1)}
            disabled={page <= 1}
            aria-label="Previous page"
          >
            ← Previous
          </button>
          <span className="fnv-pagination__status">
            Page {page} of {pageCount}
          </span>
          <button
            type="button"
            onClick={() => setPage(page + 1)}
            disabled={page >= pageCount}
            aria-label="Next page"
          >
            Next →
          </button>
        </nav>
      )}
    </div>
  );
}
