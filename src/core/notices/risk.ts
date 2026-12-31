import type { Component, RiskTier } from './types';

/** The common licenses only; extend or override it with `customMap` or the `licenseRiskMap` prop. */
export const DEFAULT_LICENSE_RISK_MAP: Record<string, RiskTier> = {
  MIT: 'permissive',
  'Apache-2.0': 'permissive',
  'BSD-2-Clause': 'permissive',
  'BSD-3-Clause': 'permissive',
  ISC: 'permissive',
  '0BSD': 'permissive',
  Unlicense: 'permissive',
  'CC0-1.0': 'permissive',
  'MPL-2.0': 'weak-copyleft',
  'LGPL-2.1': 'weak-copyleft',
  'LGPL-2.1-only': 'weak-copyleft',
  'LGPL-2.1-or-later': 'weak-copyleft',
  'LGPL-3.0': 'weak-copyleft',
  'LGPL-3.0-only': 'weak-copyleft',
  'LGPL-3.0-or-later': 'weak-copyleft',
  'EPL-1.0': 'weak-copyleft',
  'EPL-2.0': 'weak-copyleft',
  'GPL-2.0': 'copyleft',
  'GPL-2.0-only': 'copyleft',
  'GPL-2.0-or-later': 'copyleft',
  'GPL-3.0': 'copyleft',
  'GPL-3.0-only': 'copyleft',
  'GPL-3.0-or-later': 'copyleft',
  'AGPL-3.0': 'copyleft',
  'AGPL-3.0-only': 'copyleft',
  'AGPL-3.0-or-later': 'copyleft',
};

const RISK_ORDER: RiskTier[] = [
  'permissive',
  'weak-copyleft',
  'copyleft',
  'proprietary',
  'unknown',
];

function worstOf(a: RiskTier, b: RiskTier): RiskTier {
  return RISK_ORDER.indexOf(b) > RISK_ORDER.indexOf(a) ? b : a;
}

/**
 * The risk tier of a license id or expression such as `(MIT OR Apache-2.0)`. An expression gets the worst
 * tier of its ids: nothing guarantees the consumer complies with the safest choice of an OR.
 */
export function classifyLicense(
  licenseId: string | undefined | null,
  customMap: Record<string, RiskTier> = {},
): RiskTier {
  if (!licenseId) return 'unknown';
  const tierOf = (id: string): RiskTier | undefined =>
    Object.hasOwn(customMap, id) ? customMap[id] : DEFAULT_LICENSE_RISK_MAP[id];

  const normalized = licenseId.trim();
  const direct = tierOf(normalized);
  if (direct) return direct;

  let worst: RiskTier = 'permissive';
  let known = false;
  for (const id of normalized.match(/[A-Za-z0-9.\-+]+/g) ?? []) {
    if (id === 'OR' || id === 'AND' || id === 'WITH') continue;
    const tier = tierOf(id);
    if (tier) {
      worst = worstOf(worst, tier);
      known = true;
    }
  }
  return known ? worst : 'unknown';
}

/** Display name of each risk tier. */
export const RISK_LABELS: Record<RiskTier, string> = {
  permissive: 'Permissive',
  'weak-copyleft': 'Weak Copyleft',
  copyleft: 'Copyleft',
  proprietary: 'Proprietary',
  unknown: 'Unknown',
};

/** The worst tier among a component's licenses, by the same rule as `classifyLicense`. */
export function classifyComponentRisk(
  component: Component,
  customMap: Record<string, RiskTier> = {},
): RiskTier {
  if (component.licenses.length === 0) return 'unknown';
  return component.licenses.reduce<RiskTier>(
    (worst, license) => worstOf(worst, classifyLicense(license.id, customMap)),
    'permissive',
  );
}
