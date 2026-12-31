import { type DependencyChain, reportKey } from '../core/model';
import {
  type ManifestReader,
  readPackageJson,
  realPath,
  resolveInstalled,
  scannedVersion,
} from './fs';
import type { DeclaredDependency } from './project';

/** The project or one of its workspace members, as the first link of a chain. */
export interface ChainStart {
  name: string;
  dir: string;
  declared: DeclaredDependency[];
}

/**
 * The shortest chain from the project (or a workspace member) to each installed package, keyed like the
 * report. Dependencies resolve the way Node resolves them, from where each package is installed, so a
 * hoisted package is reached through the package that needs it. A package that production code can load
 * gets a production chain even when a shorter one runs through a devDependency.
 */
export function dependencyChains(
  starts: ChainStart[],
  read: ManifestReader = readPackageJson,
): Map<string, DependencyChain> {
  const chains = new Map<string, DependencyChain>();
  const visited = new Set<string>();

  const walk = (production: boolean) => {
    const queue = starts.flatMap((start) =>
      start.declared
        .filter((d) => (d.type === 'devDependency') !== production)
        .map((d) => ({ from: start.dir, name: d.name, path: [start.name] })),
    );
    // breadth first, so the first chain found to a package is a shortest one
    for (let i = 0; i < queue.length; i++) {
      const { from, name, path } = queue[i];
      const found = resolveInstalled(from, name, read);
      if (!found) continue; // not installed: the completeness check reports it
      const dir = realPath(found.dir);
      if (visited.has(dir)) continue;
      visited.add(dir);
      const { pkg } = found;
      const chain = [...path, `${pkg.name}@${pkg.version}`];
      const key = reportKey(String(pkg.name), scannedVersion(pkg.version));
      if (!chains.has(key)) chains.set(key, { path: chain, production });
      const needs = [pkg.dependencies, pkg.optionalDependencies, pkg.peerDependencies];
      for (const next of new Set(needs.flatMap((list) => Object.keys(list ?? {})))) {
        queue.push({ from: dir, name: next, path: chain });
      }
    }
  };
  walk(true);
  walk(false);
  return chains;
}
