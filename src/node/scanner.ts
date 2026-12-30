import fs from 'node:fs';
import { resolve } from 'node:path';

/** One package as license-checker-rseidelsohn reports it, with our custom format. */
export interface LicenseInfo {
  name?: string;
  licenses?: string | string[];
  repository?: string;
  licenseFile?: string;
  publisher?: string;
  email?: string;
  description?: string;
  version?: string;
  /** Directory the package is installed in */
  path?: string;
  /** Set by readers that know the dependency graph (Plug'n'Play): declared by the project itself */
  direct?: boolean;
}

/** The scanner's result, keyed by `name@version`. */
export type LicenseMap = Record<string, LicenseInfo>;

/** Which packages a scan leaves out. */
export interface ScanFilters {
  /** Skip devDependencies (and everything only they pull in) */
  production?: boolean;
  /** Skip packages marked `"private": true` */
  excludePrivatePackages?: boolean;
  /** Skip packages: `name`, `name@major` or `name@version` */
  excludePackages?: string[];
}

/** Our placeholders, so a value the package doesn't provide can be told apart from a real one. */
export const PLACEHOLDER_PREFIX = '<<Default';

// `publisher` and `email` are intentionally absent: the scanner fills them from the package's
// `author`, and a placeholder here would overwrite that real value.
const customFormat = {
  name: '<<Default Name>>',
  description: '<<Default Description>>',
  licenses: '<<Default Licenses>>',
  version: '<<Default Version>>',
  licenseFile: 'none',
  licenseModified: 'no',
};

/** The part of license-checker-rseidelsohn's init() options we use. */
interface InitOptions {
  start: string;
  json: boolean;
  customFormat: Record<string, string>;
  production?: boolean;
  excludePrivatePackages?: boolean;
  excludePackages?: string;
  clarificationsFile?: string;
}

/**
 * Scans `dir` and every package installed beneath it. `clarificationsFile` must have been validated
 * already (see clarifications.ts): this runs once per package folder in pnpm and Plug'n'Play projects.
 */
export async function scanFolder(
  dir: string,
  options: ScanFilters & { clarificationsFile?: string } = {},
): Promise<LicenseMap> {
  const init: InitOptions = { json: true, start: dir, customFormat };
  if (options.production) init.production = true;
  if (options.excludePrivatePackages) init.excludePrivatePackages = true;
  if (options.excludePackages?.length) init.excludePackages = options.excludePackages.join(';');
  if (options.clarificationsFile) init.clarificationsFile = resolve(options.clarificationsFile);

  const scanner = await import('license-checker-rseidelsohn');
  return withQuietExistsSync(
    () =>
      new Promise<LicenseMap>((resolvePromise, reject) => {
        scanner.init(init, (err, result) => {
          // a project with no dependencies (or a name npm rejects, such as "My App") has nothing to report
          if (err && /No packages found/.test(String(err))) return resolvePromise({});
          if (err) return reject(new Error(`Cannot read the packages installed in ${dir}: ${err}`));
          resolvePromise(result as unknown as LicenseMap);
        });
      }),
  );
}

let quietScans = 0;
let realExistsSync: typeof fs.existsSync | undefined;

/**
 * license-checker-rseidelsohn 4.4.2 calls `fs.existsSync(undefined)` for a dependency it can't place (one
 * that isn't installed, or lives where it doesn't look). Node answers `false`, and from Node 24 also prints
 * a DEP0187 deprecation warning for it, which users would see on every such run. While a scan runs, a call
 * without a path gets the same `false` without the warning; any other call goes to Node untouched.
 * ponytail: patches the shared `fs` object for the duration of a scan; drop it once the scanner is upgraded
 * (its 6.x line needs Node 24, see DEVELOPMENT.md).
 */
async function withQuietExistsSync<T>(scan: () => Promise<T>): Promise<T> {
  if (quietScans++ === 0) {
    const existsSync = fs.existsSync;
    realExistsSync = existsSync;
    fs.existsSync = (path) => path !== undefined && path !== null && existsSync(path);
  }
  try {
    return await scan();
  } finally {
    if (--quietScans === 0 && realExistsSync) fs.existsSync = realExistsSync;
  }
}
