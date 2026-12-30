import { existsSync } from 'node:fs';
import { copyFile, mkdir, rm, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import type { LicenseReport, PackageEntry } from '../core/model';
import { licenseFileName, type ReportMeta, runFolderName } from '../core/report-model';
import { FORMATS, type Format } from '../report/formats';
import { NO_LICENSE_FILE } from './inventory';
import { mapLimit } from './pool';
import { readVirtualFile } from './zip';

/**
 * File and folder names, kept from npm-license-tracker so pipelines that publish
 * `npm_licenses/npm_licenses.junit.xml` keep working after switching tools.
 */
const OUTPUT_FOLDER = 'npm_licenses';
const REPORT_NAME = 'npm_licenses';
const LICENSES_FOLDER = 'licenses';

const reportFile = (folder: string, extension: string): string =>
  join(folder, `${REPORT_NAME}.${extension}`);

/**
 * Creates `<parent>/<name>` and returns it. The name is claimed atomically (`mkdir` fails if it
 * exists), so a taken name gets `-2`, `-3`, ... and no run ever reuses or overwrites another's folder.
 */
export async function createRunFolder(parent: string, name: string): Promise<string> {
  await mkdir(parent, { recursive: true });
  for (let attempt = 1; ; attempt++) {
    const folder = join(parent, attempt === 1 ? name : `${name}-${attempt}`);
    try {
      await mkdir(folder);
      return folder;
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== 'EEXIST') throw err;
    }
  }
}

/**
 * Prepares `folder` to receive a run's reports directly (the `ci` option): creates it if needed and removes
 * the report files a previous run left, so a report this run doesn't write can never pass for a current one.
 * Only this tool's own report files are removed; the folder may hold other files (it may even be the project).
 */
export async function prepareFixedFolder(folder: string): Promise<string> {
  await mkdir(folder, { recursive: true });
  const extensions = ['json', ...FORMATS.map((f) => f.extension)];
  await Promise.all(extensions.map((ext) => rm(reportFile(folder, ext), { force: true })));
  return folder;
}

/**
 * The folder this run writes to: a new `<project>_<date and time>` folder under `outputDir` (default
 * `<project>/npm_licenses`), or with `ci` the output folder itself, the same on every run.
 */
export async function prepareOutputFolder(
  report: LicenseReport,
  meta: ReportMeta,
  { outputDir, ci = false }: { outputDir?: string; ci?: boolean },
): Promise<string> {
  const parent = resolve(outputDir ?? join(report.license.path, OUTPUT_FOLDER));
  try {
    return ci
      ? await prepareFixedFolder(parent)
      : await createRunFolder(parent, runFolderName(meta.projectName, meta.generatedAt));
  } catch (err) {
    throw new Error(`Cannot write to ${parent} (${err})`);
  }
}

async function writeReportFile(file: string, label: string, render: () => string): Promise<void> {
  try {
    await writeFile(file, render());
  } catch (err) {
    throw new Error(`Cannot write the ${label} report ${file} (${err})`);
  }
}

/**
 * Writes the JSON report, then the optional ones, into `folder`. One report that fails doesn't stop the
 * others: all of them are tried, then the first error is thrown.
 */
export async function writeReports(
  folder: string,
  report: LicenseReport,
  formats: Format[],
  meta: ReportMeta,
): Promise<void> {
  await writeReportFile(
    reportFile(folder, 'json'),
    'JSON',
    () => `${JSON.stringify(report, null, 2)}\n`,
  );
  const written = await Promise.allSettled(
    formats.map((f) =>
      writeReportFile(reportFile(folder, f.extension), f.label, () => f.render(report, meta)),
    ),
  );
  const failed = written.find((w): w is PromiseRejectedResult => w.status === 'rejected');
  if (failed) throw failed.reason;
}

/**
 * Which license file to copy for each package: output file name -> source file. The files are named
 * `<name>@<version>`, so the name is predictable and two versions of a package never overwrite each other.
 */
export function planLicenseFiles(packages: Record<string, PackageEntry>): {
  files: Record<string, string>;
  /** Report keys of the packages without a license file */
  missing: string[];
} {
  const files: Record<string, string> = {};
  const missing: string[] = [];
  for (const [key, entry] of Object.entries(packages)) {
    const source = entry['license file'];
    if (!source || source === NO_LICENSE_FILE) missing.push(key);
    else files[licenseFileName(entry)] = source;
  }
  return { files, missing };
}

/** Copies a license file; one inside a Yarn zip archive (`x.zip/node_modules/y/LICENSE`) is read from it. */
async function copyLicenseFile(source: string, target: string): Promise<void> {
  const data = existsSync(source) ? undefined : readVirtualFile(source);
  if (data) await writeFile(target, data);
  else await copyFile(source, target);
}

/**
 * License files copied at the same time. A file taken out of a Plug'n'Play zip archive is written with
 * `writeFile`, which keeps its file open across several steps; starting thousands at once fails with EMFILE
 * ("too many open files") where the limit is low (macOS defaults to 256 per process).
 */
const COPY_CONCURRENCY = 16;

/** Copies the planned license files into `<folder>/licenses`. */
export async function copyLicenseFiles(
  folder: string,
  files: Record<string, string>,
): Promise<void> {
  const entries = Object.entries(files);
  if (!entries.length) return; // no empty licenses/ folder
  const target = join(folder, LICENSES_FOLDER);
  try {
    await mkdir(target, { recursive: true });
    await mapLimit(entries, COPY_CONCURRENCY, ([name, source]) =>
      copyLicenseFile(source, join(target, name)),
    );
  } catch (err) {
    throw new Error(`Cannot copy the license files into ${target} (${err})`);
  }
}
