import type { LicenseReport } from './model';
import { describePackageManager } from './package-manager';
import type { PolicyViolation } from './policy';
import { summarize } from './report-model';

/** What a finished run did, besides the report itself. */
export interface RunFacts {
  /** Reports written besides the JSON, by name (`csv`, `html`, ...) */
  formats: string[];
  /** How many license files were copied; undefined when copying was turned off */
  licenseFilesCopied?: number;
  /** How many packages have no license file */
  withoutLicenseFile: number;
  /** Whether a failOn or onlyAllow rule was given */
  policyChecked: boolean;
  violations: PolicyViolation[];
  /** Packages that broke the policy but are allowed by an exception */
  excepted?: { package: string; reason: string }[];
  /** How many workspace members (the project's own code, never listed) there are */
  members?: number;
  /** The config file the options were read from */
  config?: string;
  /** The config file the failOn / onlyAllow rules came from */
  rulesFrom?: string;
}

/** Licenses listed by name; the rest are counted. The reports list them all. */
const SHOWN_LICENSES = 8;
const SHOWN_PACKAGES = 5;

const count = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`;

/** The first `limit` items, plus "N more" when there are others. */
const firstOf = (items: string[], limit: number): string[] =>
  items.length > limit ? [...items.slice(0, limit), `${items.length - limit} more`] : items;

/**
 * The lines printed once a run has written everything: what was written, the license files, the packages,
 * the licenses and the policy result. Plain text with no colour codes, so it reads the same in a terminal
 * and in a build log.
 */
export function runSummary(report: LicenseReport, run: RunFacts): string[] {
  const { total, direct, transitive, licenses } = summarize(report);
  const pm = report.license.packageManager;
  const listed = firstOf(
    licenses.map(([name, n]) => `${name} ${n}`),
    SHOWN_LICENSES,
  );
  const copied =
    run.licenseFilesCopied === undefined ? 'not copied' : `${run.licenseFilesCopied} copied`;
  const without = run.withoutLicenseFile
    ? `; ${count(run.withoutLicenseFile, 'package has', 'packages have')} none`
    : '';
  const installedWith =
    pm && pm.name !== 'unknown' ? `, installed with ${describePackageManager(pm)}` : '';

  let policy = 'not checked (no --failOn or --onlyAllow rule)';
  if (run.policyChecked) {
    policy = run.violations.length
      ? `failed, ${count(run.violations.length, 'package', 'packages')}`
      : 'passed';
    if (run.rulesFrom) policy += ` (rules from ${run.rulesFrom})`;
  }

  // a `*` marks a license the scanner guessed from text; a policy can only trust it as far as the guess goes
  const failed = new Set(run.violations.map((v) => v.package));
  const guessed = run.policyChecked
    ? Object.entries(report.license.packages)
        .filter(([key, p]) => /\*($|[\s)])/.test(p.licenses) && !failed.has(key))
        .map(([key, p]) => `${key} (${p.licenses})`)
    : [];

  return [
    ...(run.config ? [`Config: ${run.config}`] : []),
    `Wrote: ${['json', ...run.formats].join(', ')}`,
    `License files: ${copied}${without}`,
    `Packages: ${total} (${direct} direct, ${transitive} transitive)${installedWith}`,
    ...(run.members ? [`Workspace members: ${run.members}, not listed (your own code)`] : []),
    ...(listed.length ? [`Licenses: ${listed.join(', ')}`] : []),
    `Policy: ${policy}`,
    ...(run.excepted?.length
      ? [
          `Exceptions: ${count(run.excepted.length, 'package', 'packages')} allowed: ${firstOf(
            run.excepted.map((e) => `${e.package} (${e.reason})`),
            SHOWN_PACKAGES,
          ).join(', ')}`,
        ]
      : []),
    ...(guessed.length
      ? [
          `Check by hand: ${count(guessed.length, 'package', 'packages')} passed on a guessed license (marked *): ${firstOf(guessed, SHOWN_PACKAGES).join(', ')}`,
        ]
      : []),
  ];
}
