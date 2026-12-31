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

/** What the scanner and the report say when a package has no license file. */
export const NO_LICENSE_FILE = 'none';

/** The scanner's placeholder or an empty value means the package does not provide it. */
const provided = <T>(value: T | undefined): T | undefined =>
  value === undefined ||
  value === '' ||
  (typeof value === 'string' && value.startsWith(PLACEHOLDER_PREFIX))
    ? undefined
    : value;

/** The scanner gives an array for a package with several licenses. */
export function normalizeLicenses(licenses: string | string[] | undefined): string {
  const names = ([] as (string | undefined)[])
    .concat(licenses)
    .map(provided)
    .filter((l): l is string => !!l);
  return names.length ? names.join(' OR ') : NO_INFO_FOUND;
}

/**
 * Real paths of what the project and its members declare, resolved as Node would, so a hoisted package
 * counts as direct whatever range was declared.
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
 * Points each entry at its `preferredCopy`. When one version is installed in several places, the scanner
 * reports whichever copy it read last, so its paths, and with them `direct`, would vary between runs.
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

/** Opening words of the MIT, BSD, ISC, Apache, GPL family, MPL and Unlicense texts. */
const LICENSE_TEXT =
  /permission is hereby granted|redistribution and use in source and binary forms|permission to use, copy, modify|apache license,? version|gnu (?:affero |lesser |library )?general public license|mozilla public license|this is free and unencumbered software/i;

/**
 * The scanner falls back to the README when a package has no LICENSE file. A README counts only if it
 * holds license text, not just a line such as "License: MIT".
 */
function licenseFileOf(info: LicenseInfo): string | undefined {
  const file = info.licenseFile;
  if (!file || file === NO_LICENSE_FILE || !/^readme/i.test(basename(file))) return file;
  const data = existsSync(file) ? readFileSync(file) : readVirtualFile(file);
  const text = data ? Buffer.from(data).toString('utf8').replace(/\s+/g, ' ') : '';
  return LICENSE_TEXT.test(text) ? file : NO_LICENSE_FILE;
}

interface InventoryInput {
  path: string;
  scanned: LicenseMap;
  declared: DeclaredDependency[];
  /** The scanner's key for the project itself, which is left out */
  rootKey?: string;
  packageManager?: PackageManagerInfo;
  members?: Manifest[];
}

/**
 * Package metadata ends up in build logs and error messages, so it is made safe to print (see safe-text.ts).
 * The license file is a path the tool reads, so it stays as it is.
 */
const printableEntry = (entry: PackageEntry): PackageEntry =>
  Object.fromEntries(
    Object.entries(entry).map(([key, value]) => [
      key,
      typeof value === 'string' && key !== 'license file' ? printable(value) : value,
    ]),
  ) as unknown as PackageEntry;

/** One report entry per package, keyed `name:version`. */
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
