import type { PackageManagerInfo } from './package-manager';

/** What the report says where a package didn't provide a value. */
export const NO_INFO_FOUND = 'No information found';

/** One package in the report. The property names are the report's column titles. */
export interface PackageEntry {
  'package name': string;
  /** Always a string; several licenses are joined as `MIT OR ISC` */
  licenses: string;
  'download url': string;
  'license file'?: string;
  publisher: string | undefined;
  description?: string;
  'programming language': 'JavaScript';
  'package version': string;
  'publisher contact information': string;
  dependencyType: 'direct' | 'transitive';
}

/** The report's key for a package: `name:version`, with any slash in the name (a scope) made a `-`. */
export const reportKey = (name: string, version: string): string =>
  `${name.replace(/[\\/]/g, '-')}:${version}`;

/** Why a package is installed: the shortest chain from the project to it. */
export interface DependencyChain {
  /** The project (or workspace member) first, then `name@version` of each package down to this one */
  path: string[];
  /** Whether the chain starts at a dependency the project needs at run time, not a devDependency */
  production: boolean;
}

/** `app → kit@1.4.0 → lib@2.1.0 (production)` */
export const formatChain = (chain: DependencyChain): string =>
  `${chain.path.join(' → ')} (${chain.production ? 'production' : 'development'})`;

/** The JSON report, and the input of every other format. */
export interface LicenseReport {
  license: {
    path: string;
    /** Which package manager installed the scanned dependencies, and its version when known */
    packageManager?: PackageManagerInfo;
    /** Keyed by `name:version` */
    packages: Record<string, PackageEntry>;
  };
}
