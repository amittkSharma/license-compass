/** Each package's licenses by report key (`name:version`), as a baseline file holds them. */
export type LicenseSnapshot = Record<string, string>;

export interface Drift {
  added: { key: string; licenses: string }[];
  removed: { key: string; licenses: string }[];
  /** The same package at another version, or with another license */
  changed: { name: string; from: string; to: string; fromLicenses: string; toLicenses: string }[];
  /** Licenses no package had at the baseline */
  newLicenses: string[];
}

const nameOf = (key: string): string => key.slice(0, key.lastIndexOf(':'));
const versionOf = (key: string): string => key.slice(key.lastIndexOf(':') + 1);

const byName = (snapshot: LicenseSnapshot): Map<string, string[]> => {
  const names = new Map<string, string[]>();
  for (const key of Object.keys(snapshot)) {
    const name = nameOf(key);
    const keys = names.get(name);
    if (keys) keys.push(key);
    else names.set(name, [key]);
  }
  return names;
};

/**
 * What changed between two scans. A package installed at one version in each, but not the same one, is
 * "changed"; with several versions on either side there is no telling which became which, so those are
 * added and removed. Licenses are compared as reported: `MIT OR ISC` is new even when MIT and ISC are not.
 */
export function compareSnapshots(baseline: LicenseSnapshot, current: LicenseSnapshot): Drift {
  const before = byName(baseline);
  const after = byName(current);
  const drift: Drift = { added: [], removed: [], changed: [], newLicenses: [] };

  for (const [name, keys] of after) {
    const old = before.get(name) ?? [];
    if (keys.length === 1 && old.length === 1) {
      const from = old[0];
      const to = keys[0];
      if (from !== to || baseline[from] !== current[to]) {
        drift.changed.push({
          name,
          from: versionOf(from),
          to: versionOf(to),
          fromLicenses: baseline[from],
          toLicenses: current[to],
        });
      }
      continue;
    }
    for (const key of keys) {
      if (!(key in baseline)) drift.added.push({ key, licenses: current[key] });
      else if (baseline[key] !== current[key]) {
        const version = versionOf(key);
        drift.changed.push({
          name,
          from: version,
          to: version,
          fromLicenses: baseline[key],
          toLicenses: current[key],
        });
      }
    }
  }
  for (const [name, keys] of before) {
    const now = after.get(name) ?? [];
    if (keys.length === 1 && now.length === 1) continue;
    for (const key of keys) {
      if (!(key in current)) drift.removed.push({ key, licenses: baseline[key] });
    }
  }

  const known = new Set(Object.values(baseline));
  drift.newLicenses = [...new Set(Object.values(current))].filter((l) => !known.has(l)).sort();
  return drift;
}

export const hasChanges = (drift: Drift): boolean =>
  drift.added.length + drift.removed.length + drift.changed.length > 0;

/** The dependencies drifted from the baseline in a way the run was told to fail on. */
export class LicenseDriftError extends Error {
  readonly drift: Drift;

  constructor(drift: Drift, message: string) {
    super(message);
    this.name = 'LicenseDriftError';
    this.drift = drift;
  }
}
