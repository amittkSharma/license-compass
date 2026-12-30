export interface PackageManagerInfo {
  name: 'npm' | 'yarn' | 'pnpm' | 'unknown';
  /** Exact version, only when the project or the install records it (never guessed) */
  version?: string;
  /** What is known without an exact version, e.g. `4.x` from a Yarn lockfile format */
  versionHint?: string;
  /** Yarn only: `classic` (1.x) or `berry` (2+) */
  family?: 'classic' | 'berry';
  /** Where the identity or version came from, e.g. `node_modules/.modules.yaml` */
  source: string;
  lockfile?: string;
  lockfileVersion?: string;
  /** How packages are installed: a flat `node_modules`, pnpm's symlinked store, or Yarn Plug'n'Play */
  layout: 'node_modules' | 'pnpm-store' | 'pnp';
}

/** The command that installs exactly what the lockfile records, for the package manager the project uses. */
export function installCommand(pm: PackageManagerInfo): string {
  if (pm.name === 'npm') return 'npm ci';
  if (pm.name === 'pnpm') return 'pnpm install --frozen-lockfile';
  if (pm.name === 'yarn') {
    return pm.family === 'classic' ? 'yarn install --frozen-lockfile' : 'yarn install --immutable';
  }
  return 'npm install, yarn install or pnpm install';
}

/** The exact version when known, else the hint (`4.x`), else nothing. */
export const packageManagerVersion = (pm: PackageManagerInfo): string =>
  pm.version ?? pm.versionHint ?? '';

const LAYOUT_NAMES: Record<PackageManagerInfo['layout'], string> = {
  node_modules: 'node_modules',
  'pnpm-store': 'pnpm virtual store',
  pnp: "Plug'n'Play",
};

/** `lockfile yarn.lock v8, Plug'n'Play layout`, for tooltips and summaries. */
export function describePackageManagerDetails(pm: PackageManagerInfo): string {
  const lock = pm.lockfile
    ? `lockfile ${pm.lockfile}${pm.lockfileVersion ? ` v${pm.lockfileVersion}` : ''}`
    : 'no lockfile';
  return `${lock}, ${LAYOUT_NAMES[pm.layout]} layout`;
}

/** `pnpm 9.15.9`, `Yarn 4.x (Berry)`, `npm 7 or newer`, `unknown` */
export function describePackageManager(pm: PackageManagerInfo): string {
  if (pm.name === 'unknown') return 'unknown';
  const name = pm.name === 'npm' ? 'npm' : pm.name === 'pnpm' ? 'pnpm' : 'Yarn';
  const version = packageManagerVersion(pm) || 'version not recorded';
  const family =
    pm.name === 'yarn' && pm.family === 'berry'
      ? ' (Berry)'
      : pm.name === 'yarn'
        ? ' (classic)'
        : '';
  return `${name} ${version}${family}`;
}
