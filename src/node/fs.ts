import { lstatSync, readdirSync, readFileSync, realpathSync } from 'node:fs';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';

/**
 * Parses a JSON file; throws when it is missing or invalid. A leading byte order mark (BOM), which some Windows
 * editors write, is ignored as `JSON.parse` would otherwise reject it.
 */
export const readJson = (file: string): unknown =>
  JSON.parse(readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));

/** {@link readJson}, or undefined when the file is missing or not valid JSON. */
export const readJsonOrUndefined = (file: string): unknown => {
  try {
    return readJson(file);
  } catch {
    return undefined;
  }
};

/**
 * A version as the scanner reports it: semver's, which leaves out build metadata (`16.14.0+4.13.0` in
 * package.json is `16.14.0`). Every key compared with the scanner's result uses it, so that such a package
 * is neither counted as unread nor dropped by `--production`.
 */
export const scannedVersion = (version: unknown): string => String(version).replace(/\+.*$/, '');

/** `name@version` as the scanner writes it (see `scannedVersion`). */
export const packageKey = (pkg: { name?: unknown; version?: unknown }): string =>
  `${pkg.name}@${scannedVersion(pkg.version)}`;

/** Real path (symlinks resolved), or the absolute input when it does not exist. */
export const realPath = (p: string): string => {
  try {
    return realpathSync(p);
  } catch {
    return resolve(p);
  }
};

/**
 * Whether `file` is a symbolic link to a file outside `root`, or to nothing. A package can ship a `LICENSE`
 * that links to `../../.env` or `/etc/passwd`; copying it, or quoting it in a notices file, would publish that
 * file. Pass the package's own folder as `root`: the project's `.env` is inside the project. Package folders
 * themselves may be links (pnpm, `npm link`); only the file is checked.
 */
export function linksOutside(file: string, root: string): boolean {
  let link: boolean;
  try {
    link = lstatSync(file).isSymbolicLink();
  } catch {
    return false; // not on disk: a file in a Yarn zip archive, which holds no links
  }
  if (!link) return false;
  try {
    const inRoot = relative(realpathSync(root), realpathSync(file));
    return inRoot === '..' || inRoot.startsWith(`..${sep}`) || isAbsolute(inRoot);
  } catch {
    return true; // a link to nothing
  }
}

/**
 * Whether node_modules is pnpm's default layout: top-level packages are symlinks into the `.pnpm`
 * virtual store. (pnpm's `hoisted` linker also has a `.pnpm` folder, but its top-level packages are real
 * folders; ordinary symlinks such as workspace members or `npm link` do not point into `.pnpm`.)
 */
export function usesPnpmStore(root: string): boolean {
  const modules = join(root, 'node_modules');
  const linksIntoStore = (entry: string) =>
    lstatSync(entry).isSymbolicLink() && realPath(entry).includes(`${sep}.pnpm${sep}`);
  try {
    return readdirSync(modules)
      .filter((name) => !name.startsWith('.'))
      .slice(0, 50)
      .some((name) => {
        const entry = join(modules, name);
        // scoped packages are symlinks inside a real `@scope` folder
        return name.startsWith('@')
          ? readdirSync(entry)
              .slice(0, 50)
              .some((inner) => linksIntoStore(join(entry, inner)))
          : linksIntoStore(entry);
      });
  } catch {
    return false; // no node_modules
  }
}

export interface PackageJson {
  name?: string;
  version?: string;
  private?: boolean;
  /** Corepack's `<manager>@<version>` */
  packageManager?: string;
  dependencies?: Record<string, string>;
  optionalDependencies?: Record<string, string>;
  peerDependencies?: Record<string, string>;
}

/** The package.json inside `dir`, or undefined when there is none (or it is unreadable). */
export const readPackageJson = (dir: string): PackageJson | undefined =>
  (readJsonOrUndefined(join(dir, 'package.json')) as PackageJson | null | undefined) ?? undefined;

export type ManifestReader = (dir: string) => PackageJson | undefined;

/**
 * {@link readPackageJson} that remembers every answer, misses included. Resolving a name probes each parent's
 * node_modules, so one scan reads the same few thousand files many times over. Use one per scan: node_modules
 * is not expected to change while it runs.
 */
export function cachedManifests(): ManifestReader {
  const seen = new Map<string, PackageJson | undefined>();
  return (dir) => {
    if (!seen.has(dir)) seen.set(dir, readPackageJson(dir));
    return seen.get(dir);
  };
}

/**
 * Finds `name` the way Node resolves it from `fromDir`: `<dir>/node_modules/<name>` for `fromDir` and
 * each parent. Works for flat npm trees and for symlinked layouts such as pnpm's.
 */
export function resolveInstalled(
  fromDir: string,
  name: string,
  read: ManifestReader = readPackageJson,
): { dir: string; pkg: PackageJson } | undefined {
  for (let dir = fromDir; ; dir = dirname(dir)) {
    const candidate = join(dir, 'node_modules', name);
    const pkg = read(candidate);
    if (pkg) return { dir: candidate, pkg };
    if (dirname(dir) === dir) return undefined;
  }
}

/**
 * Every installed copy of each package: `name@version` -> folders, from the `node_modules` of each of
 * `roots` down through nested `node_modules`. Symlinks are not followed (pnpm's store, workspace links).
 */
export function installedCopies(
  roots: string[],
  read: ManifestReader = readPackageJson,
): Map<string, string[]> {
  const copies = new Map<string, string[]>();
  // the roots as given, so reported paths keep the user's form (no symlink is followed below them)
  const folders = roots.map((r) => join(resolve(r), 'node_modules'));
  const dirsIn = (dir: string) => {
    try {
      return readdirSync(dir, { withFileTypes: true })
        .filter((e) => e.isDirectory() && !e.name.startsWith('.'))
        .map((e) => join(dir, e.name));
    } catch {
      return [];
    }
  };
  for (let i = 0; i < folders.length; i++) {
    for (const entry of dirsIn(folders[i])) {
      for (const dir of entry.slice(entry.lastIndexOf(sep) + 1).startsWith('@')
        ? dirsIn(entry)
        : [entry]) {
        const pkg = read(dir);
        if (pkg?.name && pkg.version) {
          const key = packageKey(pkg);
          const dirs = copies.get(key);
          if (dirs) dirs.push(dir);
          else copies.set(key, [dir]);
        }
        folders.push(join(dir, 'node_modules'));
      }
    }
  }
  return copies;
}

/** The copy a report names: the fewest `node_modules` levels deep, then the first by path. */
export const preferredCopy = (dirs: string[]): string => {
  const depth = (d: string) => d.split(sep).filter((s) => s === 'node_modules').length;
  return [...dirs].sort((a, b) => depth(a) - depth(b) || (a < b ? -1 : a > b ? 1 : 0))[0];
};

/** `file` inside `fromDir`, as the same relative path inside `toDir`. */
export const samePlaceIn = (file: string, fromDir: string, toDir: string): string =>
  join(toDir, relative(fromDir, file));
