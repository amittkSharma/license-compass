import { applyExceptions, checkExceptions } from '../core/exceptions';
import { installCommand } from '../core/package-manager';
import { checkLicensePolicy, expandPresets, LicensePolicyError } from '../core/policy';
import { IncompleteScanError } from '../core/scan-gaps';
import { runSummary } from '../core/summary';
import { selectFormats } from '../report/formats';
import { type LoadedConfig, withConfig } from './config';
import { type Log, type RunOptions, type RunResult, toList } from './options';
import { copyLicenseFiles, planLicenseFiles, prepareOutputFolder, writeReports } from './output';
import { type ScanResult, scanProject } from './scan';

/** Names the config file when the failOn / onlyAllow rules in effect came from it. */
function rulesSource(given: RunOptions, config?: LoadedConfig): string | undefined {
  const fromConfig =
    (given.failOn === undefined && config?.options.failOn?.length) ||
    (given.onlyAllow === undefined && config?.options.onlyAllow?.length);
  return fromConfig ? config?.label : undefined;
}

/** Today in the local time zone, `YYYY-MM-DD`: an exception "expires 2027-06-30" lasts until that day ends here. */
const today = (now = new Date()): string =>
  [now.getFullYear(), now.getMonth() + 1, now.getDate()]
    .map((n) => String(n).padStart(2, '0'))
    .join('-');

/**
 * Scans the project with the scan options in `options`. Fails with an `IncompleteScanError` when
 * dependencies are missing or unreadable, unless `allowIncomplete` is set (then it warns).
 */
export async function scanOrFail(options: RunOptions, log: Log): Promise<ScanResult> {
  const scan = await scanProject(options.path, {
    production: options.production,
    excludePrivatePackages: options.excludePrivatePackages,
    excludePackages: toList(options.excludePackages),
    clarificationsFile: options.clarificationsFile,
  });
  for (const warning of scan.warnings) log.warn(warning);
  if (scan.gaps.length) {
    // fail before anything is written, unless the user explicitly accepts an incomplete report
    const install = installCommand(scan.packageManager);
    if (!options.allowIncomplete) throw new IncompleteScanError(scan.gaps, { install });
    log.warn(`Warning: ${new IncompleteScanError(scan.gaps, { install, written: true }).message}`);
  }
  return scan;
}

/**
 * Scans a project, writes the reports, and checks the license policy. Resolves with the folder the reports
 * are in. Rejects with an `IncompleteScanError` (nothing written) when dependencies are missing or unreadable,
 * unless `allowIncomplete` is set, and with a `LicensePolicyError` (reports written) when a rule is broken.
 */
export async function run(given: RunOptions, log: Log = console): Promise<RunResult> {
  if (!given?.path) throw new Error('No path given: set `path` to the project folder');
  const { options, config } = withConfig(given, log);
  // checked before any work, so a typo fails fast
  const formats = selectFormats(options);
  const rules = {
    failOn: expandPresets(toList(options.failOn), 'failOn'),
    onlyAllow: expandPresets(toList(options.onlyAllow), 'onlyAllow'),
  };
  const exceptions = options.exceptions ? checkExceptions(options.exceptions) : [];
  if (options.ci && options.licenseFiles === true) {
    // ci writes into the same folder every time, where copied files of earlier runs would pile up unnoticed
    throw new Error('The ci option does not copy license files: remove licenseFiles: true, or ci');
  }
  const copyLicenses = options.licenseFiles ?? !options.ci;

  const scan = await scanOrFail(options, log);
  const { report } = scan;
  // checked now, because the HTML and JUnit reports show the result, but enforced after writing them
  const found = checkLicensePolicy(report.license.packages, rules).map((v) => {
    const why = scan.why(v.package);
    return why ? { ...v, why } : v;
  });
  const day = today();
  const { violations, excepted, unused } = applyExceptions(found, exceptions, day);
  for (const e of unused) {
    log.warn(
      `Warning: the exception for "${e.package}" allows no package that breaks the policy${e.expires && e.expires < day ? ` (and it expired on ${e.expires})` : ''}; remove it`,
    );
  }
  const meta = {
    projectName: scan.projectName,
    generatedAt: new Date(),
    violations,
    licenseFiles: copyLicenses,
  };
  const folder = await prepareOutputFolder(report, meta, options);
  log.info(`Output folder: ${folder}`);
  const licenseFiles = planLicenseFiles(report.license.packages);
  // every write finishes before a failure is reported, so none is still running when the caller hears of it
  const writes = await Promise.allSettled([
    writeReports(folder, report, formats, meta),
    copyLicenses && copyLicenseFiles(folder, licenseFiles.files),
  ]);
  const failed = writes.find((w): w is PromiseRejectedResult => w.status === 'rejected');
  if (failed) throw failed.reason;

  const policyChecked = rules.failOn.length > 0 || rules.onlyAllow.length > 0;
  const summary = runSummary(report, {
    formats: formats.map((f) => f.label),
    licenseFilesCopied: copyLicenses ? Object.keys(licenseFiles.files).length : undefined,
    withoutLicenseFile: licenseFiles.missing.length,
    policyChecked,
    violations,
    excepted: excepted.map(({ violation, exception }) => ({
      package: violation.package,
      reason: exception.reason,
    })),
    members: scan.members,
    config: config?.label,
    rulesFrom: rulesSource(given, config),
  });
  for (const line of summary) log.info(line);
  if (violations.length) throw new LicensePolicyError(violations, folder);
  return { outputFolder: folder };
}
