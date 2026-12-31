import { lstatSync, readdirSync, readFileSync, realpathSync } from 'node:fs';
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';

/** Throws when the file is missing or invalid. Strips the BOM some Windows editors write. */
export const readJson = (file: string): unknown =>
  JSON.parse(readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));

export const readJsonOrUndefined = (file: string): unknown => {
  try {
    return readJson(file);
  } catch {
    return undefined;
  }
};

/**
 * The scanner drops build metadata (`16.14.0+4.13.0` becomes `16.14.0`). Every key compared with its result
 * must do the same, or such a package counts as unread and `--production` drops it.
 */
export const scannedVersion = (version: unknown): string => String(version).replace(/\+.*$/, '');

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
 * Whether `file` is a symlink to something outside `root`, or a dangling one. A package can ship a `LICENSE`
 * that links to `../../.env` or `/etc/passwd`, and copying or quoting it would publish that file. Pass the
 * package's own folder as `root`, not the project's, which holds `.env`. Only the file is checked: package
 * folders are often links themselves (pnpm, `npm link`).
 */
export function linksOutside(file: string, root: string): boolean {
  let link: boolean;
  try {
    link = lstatSync(file).isSymbolicLink();
  } catch {
    return false; // inside a Yarn zip archive, which holds no links
  }
  if (!link) return false;
  try {
    const inRoot = relative(realpathSync(root), realpathSync(file));
    return inRoot === '..' || inRoot.startsWith(`..${sep}`) || isAbsolute(inRoot);
  } catch {
    return true; // dangling
  }
}

/**
 * Whether node_modules has pnpm's default layout, with top-level packages linked into the `.pnpm` store.
 * pnpm's `hoisted` linker also creates `.pnpm`, but its top-level packages are real folders; workspace and
 * `npm link` symlinks do not point into `.pnpm`.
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

export const readPackageJson = (dir: string): PackageJson | undefined =>
  (readJsonOrUndefined(join(dir, 'package.json')) as PackageJson | null | undefined) ?? undefined;

export type ManifestReader = (dir: string) => PackageJson | undefined;

/**
 * {@link readPackageJson} that remembers every answer, misses included. Resolving a name probes each
 * parent's node_modules, so a scan would otherwise read the same files many times over. Use one per scan.
 */
export function cachedManifests(): ManifestReader {
  const seen = new Map<string, PackageJson | undefined>();
  return (dir) => {
    if (!seen.has(dir)) seen.set(dir, readPackageJson(dir));
    return seen.get(dir);
  };
}

/** Finds `name` the way Node resolves it from `fromDir`, trying `node_modules` in each parent in turn. */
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
 * Every installed copy of each package, `name@version` -> folders, from each root's `node_modules` down
 * through nested ones. Symlinks are not followed (pnpm's store, workspace links).
 */
export function installedCopies(
  roots: string[],
  read: ManifestReader = readPackageJson,
): Map<string, string[]> {
  const copies = new Map<string, string[]>();
  // not realpath'd, so reported paths keep the form the user gave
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
      for (const dir of basename(entry).startsWith('@') ? dirsIn(entry) : [entry]) {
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
  return dirs.reduce((best, dir) => {
    const deeper = depth(dir) - depth(best);
    return deeper < 0 || (deeper === 0 && dir < best) ? dir : best;
  });
};

/** `file`'s path relative to `fromDir`, rebased onto `toDir`. */
export const samePlaceIn = (file: string, fromDir: string, toDir: string): string =>
  join(toDir, relative(fromDir, file));
