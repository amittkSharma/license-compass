import type { RiskTier } from '../../core/notices/types';
import { CliError } from './errors';
import { readInputFile } from './io';

const VALID_TIERS: readonly RiskTier[] = [
  'permissive',
  'weak-copyleft',
  'copyleft',
  'proprietary',
  'unknown',
];

/**
 * Loads a `--risk-map` file: `{ "License-Id": "risk-tier" }`, as `<NoticesViewer licenseRiskMap>` takes.
 * A misspelt tier fails here instead of quietly counting as "unknown".
 */
export function loadRiskMapFile(path: string): Record<string, RiskTier> {
  const raw = readInputFile(path);

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch (error) {
    throw new CliError(`${path} is not valid JSON: ${(error as Error).message}`);
  }

  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    throw new CliError(`${path} must contain a flat JSON object of {"License-Id": "risk-tier"}`);
  }

  const map: Record<string, RiskTier> = {};
  for (const [licenseId, tier] of Object.entries(parsed)) {
    if (typeof tier !== 'string' || !VALID_TIERS.includes(tier as RiskTier)) {
      throw new CliError(
        `${path}: "${licenseId}" has an invalid risk tier (${JSON.stringify(tier)}) — must be one of ${VALID_TIERS.join(', ')}`,
      );
    }
    map[licenseId] = tier as RiskTier;
  }
  return map;
}
