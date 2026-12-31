import { existsSync, readFileSync, statSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, extname, join, resolve } from 'node:path';
import { NO_INFO_FOUND, type PackageEntry } from '../core/model';
import { type NoticeEntry, renderNotices } from '../report/notices';
import { withConfig } from './config';
import { linksOutside } from './fs';
import { NO_LICENSE_FILE } from './inventory';
import type { Log, ProjectScanOptions } from './options';
import { scanOrFail } from './run';
import { readVirtualFile } from './zip';

export const NOTICES_FILE = 'THIRD_PARTY_NOTICES.txt';

/** Names an Apache-style NOTICE file goes by. */
const NOTICE_NAMES = ['NOTICE', 'NOTICE.txt', 'NOTICE.md', 'notice', 'notice.txt', 'Notice.txt'];

export interface NoticesOptions extends ProjectScanOptions {
  /** The file to write (default: `THIRD_PARTY_NOTICES.txt` in the project); `.md` writes Markdown */
  out?: string;
}

export interface NoticesResult {
  /** Absolute path of the file written */
  file: string;
  packages: number;
  /** Report keys of the packages that have no license file to quote */
  withoutLicenseText: string[];
}

/**
 * A text file of a package, from disk or a Yarn zip archive. Never one that links outside the package
 * (see `linksOutside`): its content would be published in the notices.
 */
function readPackageText(file: string): string | undefined {
  if (linksOutside(file, dirname(file))) return undefined;
  let data: Uint8Array | undefined;
  if (existsSync(file)) {
    if (!statSync(file).isFile()) return undefined;
    data = readFileSync(file);
  } else {
    data = readVirtualFile(file);
  }
  return data && Buffer.from(data).toString('utf8').replace(/\r\n?/g, '\n');
}

function noticeEntry(entry: PackageEntry): NoticeEntry {
  const licenseFile = entry['license file'];
  const hasFile = licenseFile && licenseFile !== NO_LICENSE_FILE;
  // ponytail: NOTICE is looked for next to the license file only, so a package without a LICENSE file
  // loses its NOTICE; look in the package folder from the scan if that case turns up.
  const noticeText = hasFile
    ? NOTICE_NAMES.map((name) => readPackageText(join(dirname(licenseFile), name))).find(Boolean)
    : undefined;
  const url = entry['download url'];
  return {
    // ponytail: scoped names show as `@scope-name`, the report's form kept from npm-license-tracker;
    // the real name needs a new field in the JSON report, so it waits for a major release
    name: entry['package name'],
    version: entry['package version'],
    licenses: entry.licenses,
    ...(url !== NO_INFO_FOUND && { url }),
    ...(hasFile && { licenseText: readPackageText(licenseFile) }),
    ...(noticeText && { noticeText }),
  };
}

/**
 * Writes the third-party notices of a project: each dependency with its license text and NOTICE file.
 * Ship the file with the software (usually built with `production`, as only those packages ship).
 */
export async function writeNotices(
  given: NoticesOptions,
  log: Log = console,
): Promise<NoticesResult> {
  if (!given?.path) throw new Error('No path given: set `path` to the project folder');
  const { options } = withConfig(given, log);
  const scan = await scanOrFail(options, log);
  const packages = scan.report.license.packages;
  const keys = Object.keys(packages).sort();
  const entries = keys.map((key) => noticeEntry(packages[key]));
  const withoutLicenseText = keys.filter((_, i) => !entries[i].licenseText);

  const file = resolve(given.out ?? join(given.path, NOTICES_FILE));
  const format = extname(file).toLowerCase() === '.md' ? 'markdown' : 'text';
  try {
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, renderNotices(scan.projectName, entries, format));
  } catch (err) {
    throw new Error(`Cannot write the notices ${file} (${err})`);
  }
  log.info(`Wrote ${file}: ${keys.length} packages`);
  if (withoutLicenseText.length) {
    log.warn(
      `Warning: ${withoutLicenseText.length} package(s) have no license file to quote, only the license name: ${withoutLicenseText.join(', ')}`,
    );
  }
  return { file, packages: keys.length, withoutLicenseText };
}
