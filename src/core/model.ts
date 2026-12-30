import type { PackageManagerInfo } from './package-manager';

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
