import type { ScanGap } from '../core/scan-gaps';
import {
  type ManifestReader,
  type PackageJson,
  packageKey,
  readPackageJson,
  realPath,
  resolveInstalled,
} from './fs';
import type { DeclaredDependency } from './project';
import type { LicenseMap, ScanFilters } from './scanner';

type Options = ScanFilters & {
  members?: Manifest[];
  read?: ManifestReader;
};

/** The project or a workspace member, and what it declares. */
export interface Manifest {
  dir: string;
  /** How a gap names it: `package.json`, `packages/app/package.json` */
  label: string;
  declared: DeclaredDependency[];
}

export const isExcludedPackage = (pkg: PackageJson, options: Options): boolean =>
  (!!options.excludePrivatePackages && !!pkg.private) ||
  (options.excludePackages ?? []).some((pattern) => matchesExclusion(packageKey(pkg), pattern));

/** The scanner's rule: `name`, `name@major` or `name@version`, matched as a prefix of `name@version`. */
const matchesExclusion = (key: string, pattern: string): boolean =>
  key.startsWith(pattern.lastIndexOf('@') > 0 ? pattern : `${pattern}@`);

/**
 * Checks that the scan covers the dependency tree: every required dependency of the project and of each
 * scanned package must be installed and in the result. Without this, an uninstalled project or a layout the
 * scanner cannot read gives an empty or partial report that looks complete. Excluded packages are not gaps.
 */
export function findScanGaps(
  root: string,
  declared: DeclaredDependency[],
  scanned: LicenseMap,
  options: Options = {},
): ScanGap[] {
  // the result is keyed by `name@version`, one entry for every copy of a version, so identity rather
  // than location says whether a package was read
  const scannedKeys = new Set(Object.keys(scanned));
  const read = options.read ?? readPackageJson;
  const projects: Manifest[] = [
    { dir: root, label: 'package.json', declared },
    ...(options.members ?? []),
  ];
  const own = new Set(projects.map((p) => realPath(p.dir)));

  const gaps = new Map<string, ScanGap>();
  // packages to look beneath: everything scanned, plus excluded ones, whose dependencies still count
  const queue: { dir: string; label: string }[] = [];
  const visited = new Set<string>();
  const enqueue = (real: string, label: string) => {
    if (visited.has(real)) return;
    visited.add(real);
    queue.push({ dir: real, label });
  };

  const check = (found: ReturnType<typeof resolveInstalled>, name: string, requiredBy: string) => {
    if (!found) {
      // first reason wins, and the project's own package.json is checked first
      const key = `not-installed:${name}`;
      if (!gaps.has(key)) gaps.set(key, { kind: 'not-installed', what: name, requiredBy });
      return;
    }
    const what = packageKey(found.pkg);
    if (scannedKeys.has(what)) return;
    const dir = realPath(found.dir);
    if (own.has(dir)) return;
    if (isExcludedPackage(found.pkg, options)) {
      // left out on purpose, but what it needs still belongs in the report
      enqueue(dir, what);
      return;
    }
    const key = `not-scanned:${what}`;
    if (!gaps.has(key)) gaps.set(key, { kind: 'not-scanned', what, requiredBy, dir });
  };

  for (const project of projects) {
    for (const d of project.declared) {
      if (options.production && d.type === 'devDependency') continue;
      const found = resolveInstalled(project.dir, d.name, read);
      // may be absent: another platform's binary, a peer nobody installed
      if (!found && (d.type === 'optionalDependency' || d.type === 'peerDependency')) continue;
      check(found, d.name, project.label);
    }
  }
  for (const info of Object.values(scanned)) {
    if (info.path) enqueue(realPath(info.path), `${info.name}@${info.version}`);
  }
  for (let i = 0; i < queue.length; i++) {
    const { dir, label } = queue[i];
    const pkg = read(dir);
    // esbuild lists its platform binaries only under optionalDependencies, and a peer is installed by
    // whoever uses the package. Either may be absent; when installed, it loads at run time and is reported.
    const optional = pkg?.optionalDependencies ?? {};
    const peers = pkg?.peerDependencies ?? {};
    for (const name of new Set([
      ...Object.keys(pkg?.dependencies ?? {}),
      ...Object.keys(optional),
      ...Object.keys(peers),
    ])) {
      const found = resolveInstalled(dir, name, read);
      if (!found && (name in optional || name in peers)) continue;
      check(found, name, label);
    }
  }
  return [...gaps.values()];
}

/**
 * `name@version` of every package production code can load: what the project and its members declare
 * outside devDependencies, and everything installed that those need, resolved as Node resolves it.
 */
export function productionPackages(
  projects: Manifest[],
  read: ManifestReader = readPackageJson,
): Set<string> {
  const keys = new Set<string>();
  const visited = new Set<string>();
  const queue: string[] = [];
  const visit = (from: string, name: string) => {
    const found = resolveInstalled(from, name, read);
    if (!found) return; // findScanGaps reports it
    keys.add(packageKey(found.pkg));
    const real = realPath(found.dir);
    if (!visited.has(real)) {
      visited.add(real);
      queue.push(real);
    }
  };
  for (const project of projects) {
    for (const d of project.declared) if (d.type !== 'devDependency') visit(project.dir, d.name);
  }
  while (queue.length) {
    const dir = queue.pop() as string;
    const pkg = read(dir);
    const needs = [pkg?.dependencies, pkg?.optionalDependencies, pkg?.peerDependencies];
    for (const name of new Set(needs.flatMap((list) => Object.keys(list ?? {})))) visit(dir, name);
  }
  return keys;
}
