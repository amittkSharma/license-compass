import { relative, resolve, sep } from 'node:path';
import type { DependencyChain, LicenseReport } from '../core/model';
import type { PackageManagerInfo } from '../core/package-manager';
import { printable } from '../core/safe-text';
import type { ScanGap } from '../core/scan-gaps';
import { dependencyChains } from './chains';
import { readClarificationKeys, unusedClarifications } from './clarifications';
import { findScanGaps, type Manifest, productionPackages } from './completeness';
import { completeScan, type ScanDirectory } from './completion';
import { installedCopies, linksOutside, readPackageJson, realPath } from './fs';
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
  /** Where the dependencies are installed: the workspace root, or the project itself */
  root: string;
  /** Why a package (by report key) is installed; undefined when that can't be told */
  why(key: string): DependencyChain | undefined;
}

/** What the scan of the packages produced, before it becomes a report. */
interface Scanned {
  result: LicenseMap;
  gaps: ScanGap[];
  /** `name@version` of every installed package, reported or not */
  installed: Iterable<string>;
}

/**
 * Scans the project in `path`: which packages are installed, with which licenses, and what is missing.
 * Reads Plug'n'Play projects from Yarn's archives, and everything else from node_modules (completing what
 * the scanner misses in pnpm's layout). Monorepos are scanned from the root, with every workspace member.
 */
export async function scanProject(path: string, options: ScanOptions = {}): Promise<ScanResult> {
  const clarified = options.clarificationsFile
    ? readClarificationKeys(resolve(options.clarificationsFile))
    : [];
  const project = readProject(path);
  // run from inside a workspace member, the install (lockfile, node_modules, .pnp.cjs) is the workspace root's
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
  // each package folder is scanned whole: production is worked out here, from every workspace member
  const scanDirectory: ScanDirectory = (dir) => scanFolder(dir, { ...options, production: false });

  const { result, gaps, installed } =
    packageManager.layout === 'pnp'
      ? await scanPnp(path, project.declared, options, scanDirectory)
      : await scanNodeModules(path, project.declared, members, options, scanDirectory);

  const report = buildReport({
    path,
    scanned: result,
    declared: project.declared,
    rootKey: project.rootKey,
    packageManager,
    members,
  });
  const root = workspaceRoot ?? path;
  const linked = dropOutsideLinks(report, root);
  let chains: Map<string, DependencyChain> | undefined;
  const why = (key: string): DependencyChain | undefined => {
    // ponytail: no chains for Plug'n'Play yet (its packages live in zip archives); read .pnp.cjs if asked
    if (packageManager.layout === 'pnp') return undefined;
    chains ??= dependencyChains([
      { name: project.name, dir: path, declared: project.declared },
      ...members.map((m) => ({ ...m, name: readPackageJson(m.dir)?.name ?? m.label })),
    ]);
    return chains.get(key);
  };
  return {
    projectName: project.name,
    report,
    packageManager,
    gaps,
    members: members.length,
    warnings: [...linked, ...unusedClarifications(clarified, installed, options.excludePackages)],
    root,
    why,
  };
}

/**
 * Leaves out every license file that links outside `root` (see `linksOutside`); returns a warning for each.
 * The scanner skips such links today; this keeps it so if the scanner changes.
 */
export function dropOutsideLinks(report: LicenseReport, root: string): string[] {
  const warnings: string[] = [];
  for (const [key, entry] of Object.entries(report.license.packages)) {
    const file = entry['license file'];
    if (file && file !== NO_LICENSE_FILE && linksOutside(file, root)) {
      entry['license file'] = NO_LICENSE_FILE;
      warnings.push(
        `Warning: ${key}: the license file ${printable(file)} is a link to a file outside the project, so it is left out`,
      );
    }
  }
  return warnings;
}

/**
 * The scanner reads node_modules; a layout it only partly reads (pnpm's symlinked store) is completed.
 * Its own production mode starts from the root package.json alone, which in a monorepo declares only
 * tooling, so the whole tree is read and production is worked out here, from the root and every member.
 */
async function scanNodeModules(
  path: string,
  declared: Manifest['declared'],
  members: Manifest[],
  options: ScanOptions,
  scanDirectory: ScanDirectory,
): Promise<Scanned> {
  const filters = { ...options, members };
  const complete = await completeScan(
    path,
    declared,
    await scanDirectory(path),
    filters,
    scanDirectory,
  );
  // the project and its workspace members are its own code, not dependencies
  const own = new Set([path, ...members.map((m) => m.dir)].map(realPath));
  const needed =
    options.production &&
    productionPackages([{ dir: path, label: 'package.json', declared }, ...members]);
  const dependencies = Object.fromEntries(
    Object.entries(complete).filter(
      ([key, info]) => !(info.path && own.has(realPath(info.path))) && (!needed || needed.has(key)),
    ),
  );
  const copies = installedCopies([path, ...members.map((m) => m.dir)]);
  const result = withPreferredCopies(dependencies, copies);
  return {
    result,
    gaps: findScanGaps(path, declared, result, filters),
    installed: [...Object.keys(complete), ...copies.keys()],
  };
}
