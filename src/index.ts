/**
 * license-compass: the parts that run anywhere, Node or browser. Scanning a project and writing reports
 * need Node: import them from `license-compass/node`.
 */
export {
  compareSnapshots,
  type Drift,
  LicenseDriftError,
  type LicenseSnapshot,
} from './core/drift';
export type { DependencyChain, LicenseReport, PackageEntry } from './core/model';
export type { PackageManagerInfo } from './core/package-manager';
export {
  checkLicensePolicy,
  expandPresets,
  LicensePolicyError,
  POLICY_PRESETS,
  type PolicyViolation,
} from './core/policy';
export { IncompleteScanError, type ScanGap } from './core/scan-gaps';
