import { findScanGaps } from './completeness';
import { mapLimit } from './pool';
import type { DeclaredDependency } from './project';
import type { LicenseMap, ScanFilters } from './scanner';

export type ScanDirectory = (dir: string) => Promise<LicenseMap>;

/**
 * Scans, folder by folder, every installed package the result is missing, until the tree is covered. This is
 * how pnpm's layout is read: the scanner sees the links in `node_modules` but not their dependencies, which
 * are siblings in the `.pnpm` store. A flat install has no gaps, so nothing extra is scanned.
 */
export async function completeScan(
  root: string,
  declared: DeclaredDependency[],
  scanned: LicenseMap,
  options: ScanFilters,
  scanDirectory: ScanDirectory,
): Promise<LicenseMap> {
  const result: LicenseMap = { ...scanned };
  const tried = new Set<string>();
  for (;;) {
    const dirs = [
      ...new Set(
        findScanGaps(root, declared, result, options)
          .filter((gap) => gap.kind === 'not-scanned' && gap.dir && !tried.has(gap.dir))
          .map((gap) => gap.dir as string),
      ),
    ];
    if (!dirs.length) return result;
    for (const dir of dirs) tried.add(dir); // a folder that yields nothing must not loop forever
    for (const found of await mapLimit(dirs, 8, scanDirectory)) Object.assign(result, found);
  }
}
