import { memo, useState } from 'react';
import type { Component, NoticesSource, RiskTier } from '../../core/notices/types';
import { ComponentRow, type ComponentRowViewMode } from './ComponentRow';

export interface ComponentListProps {
  components: Component[];
  licenseRiskMap?: Record<string, RiskTier>;
  /** Renders only the rows in view. Defaults to true. */
  virtualized?: boolean;
  /**
   * The collapsed row height in px. An expanded row is taller but is not re-measured, so scrolling past
   * one is slightly off.
   */
  rowHeight?: number;
  viewportHeight?: number;
  viewMode?: ComponentRowViewMode;
  /** Shows the source format's license disclaimer in each row's detail. */
  source?: NoticesSource;
}

const OVERSCAN = 6;

// every scroll event re-renders the list; rows whose props are unchanged skip it
const Row = memo(ComponentRow);

export function ComponentList({
  components,
  licenseRiskMap,
  virtualized = true,
  rowHeight = 64,
  viewportHeight = 480,
  viewMode = 'detail',
  source,
}: ComponentListProps) {
  const [scrollTop, setScrollTop] = useState(0);

  const renderRow = (component: Component) => (
    <Row
      key={`${component.name}@${component.version ?? ''}`}
      component={component}
      licenseRiskMap={licenseRiskMap}
      viewMode={viewMode}
      source={source}
    />
  );

  if (!virtualized || components.length === 0) {
    return <ul className="fnv-list">{components.map(renderRow)}</ul>;
  }

  const startIndex = Math.max(0, Math.floor(scrollTop / rowHeight) - OVERSCAN);
  const visibleCount = Math.ceil(viewportHeight / rowHeight) + OVERSCAN * 2;
  const endIndex = Math.min(components.length, startIndex + visibleCount);

  return (
    <div
      className="fnv-list-viewport"
      style={{ height: viewportHeight, overflowY: 'auto' }}
      onScroll={(event) => setScrollTop(event.currentTarget.scrollTop)}
    >
      <div style={{ height: components.length * rowHeight, position: 'relative' }}>
        <ul
          className="fnv-list"
          style={{ position: 'absolute', top: startIndex * rowHeight, left: 0, right: 0 }}
        >
          {components.slice(startIndex, endIndex).map(renderRow)}
        </ul>
      </div>
    </div>
  );
}
