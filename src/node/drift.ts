import { existsSync, readFileSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import {
  compareSnapshots,
  type Drift,
  hasChanges,
  LicenseDriftError,
  type LicenseSnapshot,
} from '../core/drift';
import { formatChain, reportKey } from '../core/model';
import { withConfig } from './config';
import type { Log, RunOptions } from './options';
import { scanOrFail } from './run';

export const BASELINE_FILE = 'license-compass.baseline.json';

export interface DriftOptions
  extends Pick<
    RunOptions,
    | 'path'
    | 'config'
    | 'production'
    | 'excludePrivatePackages'
    | 'excludePackages'
    | 'clarificationsFile'
    | 'allowIncomplete'
  > {
  /** The baseline file (default: `license-compass.baseline.json` in the project) */
  baseline?: string;
  /** Accept the changes: save this scan as the new baseline, and don't fail */
  updateBaseline?: boolean;
  /** Fail on any change, not only on a new license */
  failOnChange?: boolean;
}

export interface DriftResult {
  drift?: Drift;
  /** Set when the baseline file was written */
  saved?: string;
}

/** A baseline as license-compliance-gate saved it: its NoticesDocument. */
interface GateBaseline {
  components: { name: string; version?: string; licenses?: { id: string }[] }[];
}

const isGateBaseline = (data: unknown): data is GateBaseline =>
  typeof data === 'object' && data !== null && Array.isArray((data as GateBaseline).components);

/** The packages and licenses in a baseline file, from license-compass or license-compliance-gate. */
function readBaseline(file: string): { snapshot: LicenseSnapshot; fromGate: boolean } {
  let data: unknown;
  try {
    data = JSON.parse(readFileSync(file, 'utf8'));
  } catch (err) {
    throw new Error(`Cannot read the baseline ${file}: ${err}`);
  }
  if (isGateBaseline(data)) {
    const snapshot: LicenseSnapshot = {};
    for (const c of data.components) {
      const licenses = (c.licenses ?? []).map((l) => l.id).join(' OR ');
      snapshot[reportKey(c.name, c.version ?? '')] = licenses || 'UNKNOWN';
    }
    return { snapshot, fromGate: true };
  }
  const packages = (data as { packages?: unknown })?.packages;
  const valid =
    typeof packages === 'object' &&
    packages !== null &&
    !Array.isArray(packages) &&
    Object.values(packages).every((l) => typeof l === 'string');
  if (!valid) {
    throw new Error(`The baseline ${file} must hold { "packages": { "name:version": "license" } }`);
  }
  return { snapshot: packages as LicenseSnapshot, fromGate: false };
}

/** Sorted, one package per line: a change to the baseline reads well in a code review. */
async function writeBaseline(file: string, snapshot: LicenseSnapshot): Promise<void> {
  const packages = Object.fromEntries(
    Object.entries(snapshot).sort(([a], [b]) => a.localeCompare(b)),
  );
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, `${JSON.stringify({ packages }, null, 2)}\n`);
}

/** The lines that describe a drift, for the log. */
function describe(drift: Drift, why: (key: string) => string | undefined): string[] {
  const lines = [
    `Added: ${drift.added.length}`,
    ...drift.added.map((p) => `  + ${p.key} (${p.licenses})`),
    `Removed: ${drift.removed.length}`,
    ...drift.removed.map((p) => `  - ${p.key} (${p.licenses})`),
    `Changed: ${drift.changed.length}`,
    ...drift.changed.map(
      (c) =>
        `  ~ ${c.name}: ${c.from} -> ${c.to}${c.fromLicenses === c.toLicenses ? '' : ` (license ${c.fromLicenses} -> ${c.toLicenses})`}`,
    ),
  ];
  if (drift.newLicenses.length) {
    lines.push(`New licenses: ${drift.newLicenses.join(', ')}`);
    const bringing = [
      ...drift.added,
      ...drift.changed.map((c) => ({ key: reportKey(c.name, c.to), licenses: c.toLicenses })),
    ].filter((p) => drift.newLicenses.includes(p.licenses));
    for (const p of bringing) {
      const chain = why(p.key);
      lines.push(`  ${p.key} (${p.licenses})${chain ? `\n    why: ${chain}` : ''}`);
    }
  }
  return lines;
}

/**
 * Compares the project's dependencies with a saved baseline. Without a baseline, saves one. Rejects with a
 * `LicenseDriftError` when a license is new since the baseline (or, with `failOnChange`, on any change),
 * unless `updateBaseline` accepts the changes.
 */
export async function drift(given: DriftOptions, log: Log = console): Promise<DriftResult> {
  if (!given?.path) throw new Error('No path given: set `path` to the project folder');
  const { options } = withConfig(given, log);
  const file = resolve(given.baseline ?? join(given.path, BASELINE_FILE));
  const scan = await scanOrFail(options, log);
  const current = Object.fromEntries(
    Object.entries(scan.report.license.packages).map(([key, entry]) => [key, entry.licenses]),
  );

  if (!existsSync(file)) {
    await writeBaseline(file, current);
    log.info(
      `No baseline at ${file}: saved this scan (${Object.keys(current).length} packages) as the baseline`,
    );
    return { saved: file };
  }
  const { snapshot, fromGate } = readBaseline(file);
  if (fromGate) {
    log.warn(
      `Notice: ${file} is license-compliance-gate's baseline; run with --update-baseline once to save it in license-compass's form`,
    );
  }
  const result = compareSnapshots(snapshot, current);
  log.info(`Baseline: ${file} (${Object.keys(snapshot).length} packages)`);
  for (const line of describe(result, (key) => {
    const chain = scan.why(key);
    return chain && formatChain(chain);
  })) {
    log.info(line);
  }

  if (given.updateBaseline) {
    await writeBaseline(file, current);
    log.info(`Saved this scan as the baseline: ${file}`);
    return { drift: result, saved: file };
  }
  if (result.newLicenses.length) {
    const n = result.newLicenses.length;
    throw new LicenseDriftError(
      result,
      `${n} license${n === 1 ? ' is' : 's are'} new since the baseline: ${result.newLicenses.join(', ')}. Check ${n === 1 ? 'it' : 'them'}, then accept with --update-baseline`,
    );
  }
  if (given.failOnChange && hasChanges(result)) {
    throw new LicenseDriftError(
      result,
      'The dependencies changed since the baseline. Check the changes, then accept them with --update-baseline',
    );
  }
  return { drift: result };
}
