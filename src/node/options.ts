import type { LicenseException } from '../core/exceptions';
import type { FormatFlag, FormatName } from '../report/formats';

export interface RunOptions extends Partial<Record<FormatFlag, boolean>> {
  /** The project to scan: the folder with package.json */
  path: string;
  /**
   * Read options from a config file: `true` looks for `license-compass.json` or a `"licenseCompass"` key in
   * package.json, in `path` and then in its workspace root; a string names the file. Options given here win.
   * Not read unless set (the CLI sets it unless `--no-config` is given).
   */
  config?: boolean | string;
  /** Reports to write besides the JSON: `'all'`, or a list such as `['html', 'csv']` */
  formats?: 'all' | FormatName[];
  /** Write the report even if the scan is incomplete (missing or unreadable dependencies). A warning is logged. */
  allowIncomplete?: boolean;
  /** Folder to create the run folder in. Defaults to `<path>/npm_licenses`, inside the scanned project. */
  outputDir?: string;
  /** Copy each package's license file into `licenses/` next to the reports. Defaults to `true` (`false` with `ci`). */
  licenseFiles?: boolean;
  /**
   * For build pipelines: write the reports straight into the output folder (`outputDir`, default
   * `<path>/npm_licenses`) instead of a new dated folder, replacing the previous run's reports, and copy
   * no license files. Only this tool's own report files are replaced; nothing else in the folder is touched.
   */
  ci?: boolean;
  /** Skip devDependencies (and everything only they pull in) */
  production?: boolean;
  /** Skip packages marked `"private": true` */
  excludePrivatePackages?: boolean;
  /** Skip packages: `name`, `name@major` or `name@version` */
  excludePackages?: string[];
  /** JSON file stating the licenses of packages whose license can't be detected */
  clarificationsFile?: string;
  /** Fail (after writing the reports) if a package carries one of these licenses; `@presets` allowed */
  failOn?: string[];
  /** Fail (after writing the reports) unless a package's licenses are covered by these; `@presets` allowed */
  onlyAllow?: string[];
  /** Packages allowed to break failOn / onlyAllow, each with a reason; an expired one allows nothing */
  exceptions?: LicenseException[];
}

/** The options of a command that scans a project without writing the reports: drift, notices, init. */
export type ProjectScanOptions = Pick<
  RunOptions,
  | 'path'
  | 'config'
  | 'production'
  | 'excludePrivatePackages'
  | 'excludePackages'
  | 'clarificationsFile'
  | 'allowIncomplete'
>;

/** What `run()` resolves with. */
export interface RunResult {
  /** The folder holding this run's reports (absolute). With `ci`, the output folder itself. */
  outputFolder: string;
}

/** Where a run reports progress: `info` for the summary, `warn` for problems that don't stop it. */
export interface Log {
  info(line: string): void;
  warn(line: string): void;
}

/** Accepts a list, or a `;`-separated string (the CLI form); anything else is an empty list. */
export function toList(value: unknown): string[] {
  const items = Array.isArray(value) ? value : typeof value === 'string' ? value.split(';') : [];
  return items.map((item) => String(item).trim()).filter(Boolean);
}
