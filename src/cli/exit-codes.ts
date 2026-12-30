import { CommanderError } from 'commander';
import { LicenseDriftError } from '../core/drift';
import { LicensePolicyError } from '../core/policy';
import { IncompleteScanError } from '../core/scan-gaps';
import { ProjectsFailedError } from '../node/projects';

/** What the exit code tells a build pipeline. */
export const EXIT_CODES = {
  ok: 0,
  /** A failOn / onlyAllow rule was broken (the reports were written), or a license is new since the baseline */
  policyViolation: 1,
  /** Dependencies are missing or unreadable; nothing was written */
  incompleteScan: 2,
  /** A wrong option, a broken config, an unreadable project, or anything else */
  error: 3,
} as const;

/** For several projects, the most serious result among them. */
export function exitCodeFor(err: unknown): number {
  if (err instanceof ProjectsFailedError)
    return Math.max(...err.failures.map((f) => exitCodeFor(f.error)));
  if (err instanceof LicensePolicyError || err instanceof LicenseDriftError) {
    return EXIT_CODES.policyViolation;
  }
  if (err instanceof IncompleteScanError) return EXIT_CODES.incompleteScan;
  // --help and --version end parsing with exit code 0
  if (err instanceof CommanderError && err.exitCode === 0) return EXIT_CODES.ok;
  return EXIT_CODES.error;
}
