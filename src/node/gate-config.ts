import { POLICY_PRESETS } from '../core/policy';

/** license-compliance-gate's policy file, read so a project can switch tools before rewriting it. */
export const GATE_CONFIG_FILE = 'compliance.config.json';

const GATE_KEYS = ['disallowedLicenses', 'disallowedRiskTiers', 'licenseRiskMap'];

/** The gate's risk tiers, as license-compass presets. `proprietary` had no licenses of its own. */
const TIER_PRESETS: Record<string, string | undefined> = {
  permissive: '@permissive',
  'weak-copyleft': '@weak-copyleft',
  copyleft: '@strong-copyleft',
  unknown: '@unknown',
  proprietary: undefined,
};

export interface TranslatedGateConfig {
  /** The license-compass options with the same effect */
  options: { failOn?: string[] };
  /** Where the translation differs from the gate's check, one line each */
  differences: string[];
}

/** True for an object that only has the gate's keys, such as a file passed to the gate's `--policy`. */
export const isGateConfig = (data: unknown): boolean =>
  typeof data === 'object' &&
  data !== null &&
  !Array.isArray(data) &&
  Object.keys(data).length > 0 &&
  Object.keys(data).every((key) => GATE_KEYS.includes(key));

const isStringList = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every((item) => typeof item === 'string');

/** The preset whose licenses include `id`, if any. */
const presetOf = (id: string): string | undefined =>
  Object.entries(POLICY_PRESETS).find(([, ids]) =>
    ids.some((known) => known.toLowerCase() === id.toLowerCase()),
  )?.[0];

/**
 * Turns the gate's policy into failOn rules with the same effect, and lists where it can't be the same. A
 * licenseRiskMap entry that moves a license to another tier, or rates a whole expression, is dropped: the
 * license is checked as itself instead, which can only make the check stricter. The one looser case is the
 * "unknown" tier, which in the gate also held every license it didn't recognise.
 */
export function translateGateConfig(data: unknown, label: string): TranslatedGateConfig {
  const fail = (message: string): never => {
    throw new Error(`${label}: ${message}`);
  };
  if (typeof data !== 'object' || data === null || Array.isArray(data)) {
    return fail('must be a JSON object');
  }
  const config = data as Record<string, unknown>;
  const unknown = Object.keys(config).filter((key) => !GATE_KEYS.includes(key));
  if (unknown.length) {
    fail(
      `unknown key(s) ${unknown.map((k) => `"${k}"`).join(', ')}: expected only ${GATE_KEYS.join(', ')}`,
    );
  }
  const {
    disallowedLicenses = [],
    disallowedRiskTiers = ['copyleft'],
    licenseRiskMap = {},
  } = config;
  if (!isStringList(disallowedLicenses)) fail('"disallowedLicenses" must be an array of strings');
  if (!isStringList(disallowedRiskTiers)) fail('"disallowedRiskTiers" must be an array of strings');
  if (
    typeof licenseRiskMap !== 'object' ||
    licenseRiskMap === null ||
    Array.isArray(licenseRiskMap)
  ) {
    fail('"licenseRiskMap" must be an object');
  }
  const tiers = disallowedRiskTiers as string[];
  for (const tier of tiers) {
    if (!Object.hasOwn(TIER_PRESETS, tier)) {
      fail(`unknown risk tier "${tier}": expected ${Object.keys(TIER_PRESETS).join(', ')}`);
    }
  }

  const failOn = new Set<string>(disallowedLicenses as string[]);
  for (const tier of tiers) {
    const preset = TIER_PRESETS[tier];
    if (preset) failOn.add(preset);
  }
  const differences: string[] = [];
  if (tiers.includes('unknown')) {
    differences.push(
      '"unknown": @unknown fails a package without a license; the gate also failed licenses it did not recognise (add onlyAllow for that)',
    );
  }
  for (const [id, tier] of Object.entries(licenseRiskMap as Record<string, unknown>)) {
    const blocked = tiers.includes(String(tier));
    const isExpression = /[\s()]/.test(id.trim());
    if (blocked && !isExpression) {
      failOn.add(id);
    } else if (
      isExpression ||
      (presetOf(id) && `@${presetOf(id)}` !== TIER_PRESETS[String(tier)])
    ) {
      // moving a license to another tier, or rating a whole expression, has no license-compass equivalent
      differences.push(
        `licenseRiskMap "${id}": "${tier}" is dropped; the license is checked as itself`,
      );
    }
  }
  return { options: failOn.size ? { failOn: [...failOn] } : {}, differences };
}
