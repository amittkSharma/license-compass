import { RISK_LABELS } from '../../core/notices/risk';
import type { RiskTier } from '../../core/notices/types';
import { RiskIcon } from './RiskIcon';

export interface LicenseBadgeProps {
  risk: RiskTier;
  /** The license to show. Without it the badge shows the risk-tier label. */
  label?: string;
  /** Adds the risk-tier label after `label`, as in "MIT · Permissive". Defaults to true. */
  showRiskLabel?: boolean;
  /** `badge` (default) is the coloured pill; `plain` is unstyled text with a risk icon. */
  variant?: 'badge' | 'plain';
}

export function LicenseBadge({
  risk,
  label,
  showRiskLabel = true,
  variant = 'badge',
}: LicenseBadgeProps) {
  const riskLabel = RISK_LABELS[risk];
  let display = riskLabel;
  if (label) display = showRiskLabel ? `${label} · ${riskLabel}` : label;

  if (variant === 'plain') {
    return (
      <span
        className={`fnv-row__plain-label fnv-row__risk-label fnv-risk--${risk}`}
        title={riskLabel}
      >
        <RiskIcon risk={risk} />
        <span>{display}</span>
      </span>
    );
  }

  return (
    <span className={`fnv-badge fnv-badge--${risk}`} title={riskLabel}>
      {display}
    </span>
  );
}
