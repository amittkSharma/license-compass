import { existsSync, readFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { type LicenseReport, NO_INFO_FOUND, type PackageEntry, reportKey } from '../core/model';
import type { PackageManagerInfo } from '../core/package-manager';
import { printable } from '../core/safe-text';
import type { Manifest } from './completeness';
import { preferredCopy, realPath, resolveInstalled, samePlaceIn } from './fs';
import type { DeclaredDependency } from './project';
import { type LicenseInfo, type LicenseMap, PLACEHOLDER_PREFIX } from './scanner';
import { readVirtualFile } from './zip';

export { NO_INFO_FOUND };
/** What the scanner (and the report) says when a package has no license file */
export const NO_LICENSE_FILE = 'none';

/** The scanner's placeholder, or an empty value, means the package doesn't provide it. */
const provided = <T>(value: T | undefined): T | undefined =>
  value === undefined ||
  value === '' ||
  (typeof value === 'string' && value.startsWith(PLACEHOLDER_PREFIX))
    ? undefined
    : value;

/** The scanner gives a string, or an array for a package with several licenses. */
export function normalizeLicenses(licenses: string | string[] | undefined): string {
  const names = ([] as (string | undefined)[])
    .concat(licenses)
    .map(provided)
    .filter((l): l is string => !!l);
  return names.length ? names.join(' OR ') : NO_INFO_FOUND;
}

/**
 * Where the dependencies that the project and its workspace members declare are installed. A package is
 * "direct" when Node would load it for a declared name from there (walking up `node_modules`, so hoisted
 * packages count), whatever range was declared. Compared by real path (pnpm, links).
 */
function declaredLocations(projects: Manifest[]): Set<string> {
  return new Set(
    projects.flatMap((p) =>
      p.declared.map((d) =>
        realPath(resolveInstalled(p.dir, d.name)?.dir ?? join(p.dir, 'node_modules', d.name)),
      ),
    ),
  );
}

/**
 * When one version can be reached in several places (nested copies, or one folder through a link), the
 * scanner reads them concurrently and reports whichever came last, so the paths (license file, and the
 * location `direct` is decided by) changed between runs. Each entry names the same copy every time, see
 * `preferredCopy`. Copies of one version are the same files.
 */
export function withPreferredCopies(result: LicenseMap, copies: Map<string, string[]>): LicenseMap {
  return Object.fromEntries(
    Object.entries(result).map(([key, info]) => {
      const dirs = copies.get(key);
      if (!info.path || !dirs?.length) return [key, info];
      const to = preferredCopy(dirs);
      if (info.path === to) return [key, info];
      const file = info.licenseFile;
      const moved = file && file !== NO_LICENSE_FILE ? samePlaceIn(file, info.path, to) : file;
      // ponytail: a copy that differs from its twin (patched by hand) keeps what the scanner read
      if (moved && moved !== NO_LICENSE_FILE && !existsSync(moved)) return [key, info];
      return [key, { ...info, path: to, licenseFile: moved }];
    }),
  );
}

/** The opening words of a license text (not just its name): MIT, BSD, ISC, Apache, GPL family, MPL, Unlicense. */
const LICENSE_TEXT =
  /permission is hereby granted|redistribution and use in source and binary forms|permission to use, copy, modify|apache license,? version|gnu (?:affero |lesser |library )?general public license|mozilla public license|this is free and unencumbered software/i;

/**
 * The scanner falls back to the README when a package has no LICENSE file, so a README that only says
 * "License: MIT" was copied and counted as a license file. A README counts only if it holds license text.
 */
function licenseFileOf(info: LicenseInfo): string | undefined {
  const file = info.licenseFile;
  if (!file || file === NO_LICENSE_FILE || !/^readme/i.test(basename(file))) return file;
  const data = existsSync(file) ? readFileSync(file) : readVirtualFile(file);
  const text = data ? Buffer.from(data).toString('utf8').replace(/\s+/g, ' ') : '';
  return LICENSE_TEXT.test(text) ? file : NO_LICENSE_FILE;
}

export interface InventoryInput {
  /** The scanned project folder */
  path: string;
  scanned: LicenseMap;
  /** What the project's package.json declares */
  declared: DeclaredDependency[];
  /** The scanner's key for the project itself, which is not one of its dependencies */
  rootKey?: string;
  packageManager?: PackageManagerInfo;
  /** Workspace members: what they declare is direct too */
  members?: Manifest[];
}

/**
 * A package's metadata made safe to print (see safe-text.ts): it ends up in build logs, the run summary and
 * error messages. The license file is a path the tool reads, so it is kept as it is.
 */
const printableEntry = (entry: PackageEntry): PackageEntry =>
  Object.fromEntries(
    Object.entries(entry).map(([key, value]) => [
      key,
      typeof value === 'string' && key !== 'license file' ? printable(value) : value,
    ]),
  ) as unknown as PackageEntry;

/** Turns the scanner's result into the report: one entry per package, keyed `name:version`. */
export function buildReport(input: InventoryInput): LicenseReport {
  const { path, scanned, declared, rootKey, packageManager, members = [] } = input;
  const directLocations = declaredLocations([
    { dir: path, label: 'package.json', declared },
    ...members,
  ]);
  const isDirect = (key: string, info: LicenseInfo): boolean =>
    info.direct ??
    (info.path ? directLocations.has(realPath(info.path)) : declared.some((d) => d.label === key));

  const packages: Record<string, PackageEntry> = {};
  for (const [key, info] of Object.entries(scanned)) {
    if (key === rootKey) continue;
    const downloadUrl = info.repository ? info.repository.replace('git+', '') : NO_INFO_FOUND;
    const name = provided(info.name);
    const entry = printableEntry({
      'package name': name ? name.replace(/[\\/]/g, '-') : NO_INFO_FOUND,
      licenses: normalizeLicenses(info.licenses),
      'download url': downloadUrl,
      'license file': licenseFileOf(info),
      publisher:
        provided(info.publisher) ??
        (info.repository ? info.repository.split('/').slice(-2, -1)[0] : undefined) ??
        NO_INFO_FOUND,
      description: provided(info.description) ?? NO_INFO_FOUND,
      'programming language': 'JavaScript',
      'package version': provided(info.version) ?? NO_INFO_FOUND,
      'publisher contact information': provided(info.email) ?? downloadUrl,
      dependencyType: isDirect(key, info) ? 'direct' : 'transitive',
    });
    packages[reportKey(entry['package name'], entry['package version'])] = entry;
  }
  return { license: { path, ...(packageManager && { packageManager }), packages } };
}
