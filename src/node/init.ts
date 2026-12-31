import { writeFile } from 'node:fs/promises';
import { join, relative, resolve, sep } from 'node:path';
import type { LicenseException } from '../core/exceptions';
import { checkLicensePolicy, expandPresets, licenseIds, POLICY_PRESETS } from '../core/policy';
import { CONFIG_FILE, loadConfig } from './config';
import type { Log, ProjectScanOptions } from './options';
import { scanOrFail } from './run';

export interface InitResult {
  /** The config file written (absolute) */
  file: string;
  /** The licenses the config allows: every one in use, except those that are no license at all */
  onlyAllow: string[];
  /** The packages whose license the scan could not read, allowed one by one as exceptions */
  exceptions: LicenseException[];
}

/** Licenses that say nothing (`UNKNOWN`, `No information found`): allowing them would allow anything. */
const UNREADABLE = new Set(POLICY_PRESETS.unknown.map((id) => id.toLowerCase()));
/** An SPDX license id, or a `LicenseRef-`; free text such as `Custom: see LICENSE` is not one */
const isLicenseId = (id: string): boolean =>
  /^[A-Za-z0-9][\w.+-]*$/.test(id) && !UNREADABLE.has(id.toLowerCase());

/**
 * Writes a starter `license-compass.json` that passes today: `onlyAllow` lists every license in use, and
 * each package whose license can't be read is an exception, to check by hand. From then on, a dependency
 * with any other license fails the run. The scan options given are kept in the file, so later runs scan
 * the same packages. Refuses to replace a config.
 */
export async function initConfig(
  given: ProjectScanOptions,
  log: Log = console,
): Promise<InitResult> {
  if (!given?.path) throw new Error('No path given: set `path` to the project folder');
  const existing = loadConfig(given.path, true);
  if (existing) {
    throw new Error(`There is a config already: ${existing.label}. Edit it instead`);
  }
  const scan = await scanOrFail({ ...given, config: false }, log);
  const packages = scan.report.license.packages;

  const allowed = new Map<string, string>(); // lower-cased -> as written
  for (const entry of Object.values(packages)) {
    for (const id of licenseIds(entry.licenses)) {
      if (isLicenseId(id) && !allowed.has(id.toLowerCase())) allowed.set(id.toLowerCase(), id);
    }
  }
  const onlyAllow = [...allowed.values()].sort((a, b) => a.localeCompare(b));
  const exceptions = checkLicensePolicy(packages, { onlyAllow }).map(({ package: key }) => ({
    package: `${packages[key]['package name']}@${packages[key]['package version']}`,
    reason: `TODO: license not detected (${packages[key].licenses}); check it, then say why it is allowed`,
  }));

  const { production, excludePrivatePackages, excludePackages, clarificationsFile } = given;
  const config = {
    onlyAllow,
    ...(exceptions.length && { exceptions }),
    ...(production && { production }),
    ...(excludePrivatePackages && { excludePrivatePackages }),
    ...(excludePackages?.length && { excludePackages }),
    // relative to the config file, which is where the config reads it from
    ...(clarificationsFile && {
      clarificationsFile: relative(given.path, resolve(clarificationsFile)).split(sep).join('/'),
    }),
  };
  const file = resolve(join(given.path, CONFIG_FILE));
  try {
    await writeFile(file, `${JSON.stringify(config, null, 2)}\n`, { flag: 'wx' }); // never replaces a file
  } catch (err) {
    throw new Error(`Cannot write ${file} (${err})`);
  }
  log.info(`Wrote ${file}: ${onlyAllow.length} licenses allowed (${onlyAllow.join(', ')})`);
  // allowing what is in use is the point of init, but a strong copyleft license should be a decision
  const copyleft = new Set(
    expandPresets(['@strong-copyleft'], 'init').map((id) => id.toLowerCase()),
  );
  const decide = onlyAllow.filter((id) => copyleft.has(id.toLowerCase()));
  if (decide.length) {
    const one = decide.length === 1;
    log.warn(
      `Note: ${decide.join(', ')} ${one ? 'is a strong copyleft license' : 'are strong copyleft licenses'}, allowed because ${one ? 'a dependency uses it' : 'dependencies use them'} today; remove ${one ? 'it' : 'them'} from onlyAllow unless that is intended`,
    );
  }
  if (exceptions.length) {
    log.warn(
      `Check by hand: ${exceptions.length} package(s) have no license the scan could read; each is an exception with a TODO reason: ${exceptions.map((e) => e.package).join(', ')}`,
    );
  }
  return { file, onlyAllow, exceptions };
}
