import { dirname, relative, resolve, sep } from 'node:path';
import type { DependencyChain, LicenseReport } from '../core/model';
import type { PackageManagerInfo } from '../core/package-manager';
import { printable } from '../core/safe-text';
import type { ScanGap } from '../core/scan-gaps';
import { dependencyChains } from './chains';
import { readClarificationKeys, unusedClarifications } from './clarifications';
import { findScanGaps, type Manifest, productionPackages } from './completeness';
import { completeScan, type ScanDirectory } from './completion';
import {
  cachedManifests,
  installedCopies,
  linksOutside,
  type ManifestReader,
  realPath,
} from './fs';
import { buildReport, NO_LICENSE_FILE, withPreferredCopies } from './inventory';
import { detectPackageManager } from './package-manager';
import { scanPnp } from './pnp';
import { declaredIn, readProject } from './project';
import { type LicenseMap, type ScanFilters, scanFolder } from './scanner';
import { findWorkspaceMembers, findWorkspaceRoot } from './workspaces';

export interface ScanOptions extends ScanFilters {
  /** JSON file stating the licenses of packages whose license can't be detected */
  clarificationsFile?: string;
}

export interface ScanResult {
  /** The project's name, from its package.json (or its folder name) */
  projectName: string;
  report: LicenseReport;
  packageManager: PackageManagerInfo;
  /** Dependencies that are missing or couldn't be read; the report leaves them out */
  gaps: ScanGap[];
  /** How many workspace members the project has (its own code, not listed) */
  members: number;
  /** Problems that don't make the report wrong, such as a clarification that matched nothing */
  warnings: string[];
  /** Why a package (by report key) is installed; undefined when that can't be told */
  why(key: string): DependencyChain | undefined;
}

interface Scanned {
  result: LicenseMap;
  gaps: ScanGap[];
  /** `name@version` of every installed package, reported or not */
  installed: Iterable<string>;
}

/**
 * Scans the project in `path` for its installed packages, their licenses, and what is missing. A monorepo
 * is scanned from the root with every workspace member.
 */
export async function scanProject(path: string, options: ScanOptions = {}): Promise<ScanResult> {
  const clarified = options.clarificationsFile
    ? readClarificationKeys(resolve(options.clarificationsFile))
    : [];
  const project = readProject(path);
  // inside a workspace member, the lockfile, node_modules and .pnp.cjs belong to the workspace root
  const workspaceRoot = findWorkspaceRoot(path);
  const packageManager = detectPackageManager(workspaceRoot ?? path);
  if (workspaceRoot && packageManager.layout === 'pnp') {
    throw new Error(
      `${path} is a workspace member of a Yarn Plug'n'Play project: run the tool in the workspace root, ${workspaceRoot}`,
    );
  }
  const members: Manifest[] = findWorkspaceMembers(path).map((dir) => ({
    dir,
    label: `${relative(realPath(path), dir).split(sep).join('/')}/package.json`,
    declared: declaredIn(dir),
  }));
  // the scanner's own production mode sees only one package.json; production is worked out in scanNodeModules
  const scanDirectory: ScanDirectory = (dir) => scanFolder(dir, { ...options, production: false });
  const read = cachedManifests();

  const { result, gaps, installed } =
    packageManager.layout === 'pnp'
      ? await scanPnp(path, project.declared, options, scanDirectory)
      : await scanNodeModules(path, project.declared, members, options, scanDirectory, read);

  const report = buildReport({
    path,
    scanned: result,
    declared: project.declared,
    rootKey: project.rootKey,
    packageManager,
    members,
  });
  const linked = dropOutsideLinks(report);
  let chains: Map<string, DependencyChain> | undefined;
  const why = (key: string): DependencyChain | undefined => {
    // ponytail: no chains for Plug'n'Play yet (its packages live in zip archives); read .pnp.cjs if asked
    if (packageManager.layout === 'pnp') return undefined;
    chains ??= dependencyChains(
      [
        { name: project.name, dir: path, declared: project.declared },
        ...members.map((m) => ({ ...m, name: read(m.dir)?.name ?? m.label })),
      ],
      read,
    );
    return chains.get(key);
  };
  return {
    projectName: project.name,
    report,
    packageManager,
    gaps,
    members: members.length,
    warnings: [...linked, ...unusedClarifications(clarified, installed, options.excludePackages)],
    why,
  };
}

/**
 * Drops every license file that links outside its package (see `linksOutside`) and returns a warning for
 * each. The scanner already skips them; this guards against that changing.
 */
export function dropOutsideLinks(report: LicenseReport): string[] {
  const warnings: string[] = [];
  for (const [key, entry] of Object.entries(report.license.packages)) {
    const file = entry['license file'];
    if (file && file !== NO_LICENSE_FILE && linksOutside(file, dirname(file))) {
      entry['license file'] = NO_LICENSE_FILE;
      warnings.push(
        `Warning: ${key}: the license file ${printable(file)} is a link to a file outside the package, so it is left out`,
      );
    }
  }
  return warnings;
}

/**
 * Reads node_modules, completing what the scanner misses in pnpm's symlinked store. The scanner's production
 * mode starts from the root package.json alone, which in a monorepo declares only tooling, so production is
 * worked out here from the root and every member.
 */
async function scanNodeModules(
  path: string,
  declared: Manifest['declared'],
  members: Manifest[],
  options: ScanOptions,
  scanDirectory: ScanDirectory,
  read: ManifestReader,
): Promise<Scanned> {
  const filters = { ...options, members, read };
  const complete = await completeScan(
    path,
    declared,
    await scanDirectory(path),
    filters,
    scanDirectory,
  );
  const ownDirs = [path, ...members.map((m) => m.dir)];
  // the project and its members are its own code, not dependencies
  const own = new Set(ownDirs.map(realPath));
  const needed =
    options.production &&
    productionPackages([{ dir: path, label: 'package.json', declared }, ...members], read);
  const dependencies = Object.fromEntries(
    Object.entries(complete).filter(
      ([key, info]) => !(info.path && own.has(realPath(info.path))) && (!needed || needed.has(key)),
    ),
  );
  const copies = installedCopies(ownDirs, read);
  const result = withPreferredCopies(dependencies, copies);
  return {
    result,
    gaps: findScanGaps(path, declared, result, filters),
    installed: [...Object.keys(complete), ...copies.keys()],
  };
}
