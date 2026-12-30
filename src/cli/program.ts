import { Command } from 'commander';
import { POLICY_PRESETS } from '../core/policy';
import { type RunOptions, toList } from '../node/options';

/** The options as commander parses them: lists are still `;`-separated text. */
export interface CliOptions {
  path?: string;
  config?: string | false;
  format?: string;
  outputDir?: string;
  ci?: boolean;
  noLicenseFiles?: boolean;
  production?: boolean;
  failOn?: string;
  onlyAllow?: string;
  excludePrivatePackages?: boolean;
  excludePackages?: string;
  clarificationsFile?: string;
  allowIncomplete?: boolean;
  isExcel?: boolean;
  isHtml?: boolean;
  isJunit?: boolean;
  isMarkdown?: boolean;
}

const presetList = Object.entries(POLICY_PRESETS)
  .map(
    ([name, ids]) => `  @${name}: ${ids.filter((id) => !/-(only|or-later)$/.test(id)).join(', ')}`,
  )
  .join('\n');

const HELP_AFTER = `
Examples:
  license-compass --path . --format all
  license-compass --path . --production --format html,markdown
  license-compass --path . --failOn "GPL-3.0;AGPL-3.0"
  license-compass --path . --ci --production --format junit --onlyAllow "@permissive"

License presets, usable in --failOn and --onlyAllow next to your own ids ("@permissive;Python-2.0"):
${presetList}
  (GPL, LGPL and AGPL entries also match their -only and -or-later forms.)

Every run writes to a new folder and prints where (with --ci: always the same folder, npm_licenses by default).

Exit codes:
  0  everything passed
  1  a --failOn / --onlyAllow rule was broken (the reports are written)
  2  the scan is incomplete: a dependency is missing or unreadable (nothing is written)
  3  a wrong option, a broken config file, or another error`;

export function buildProgram(version: string): Command {
  return new Command()
    .name('license-compass')
    .description('Write a license report for every dependency of a project (npm, Yarn and pnpm).')
    .version(version)
    .option('--path <folder>', 'The project to scan: the folder that has package.json (required)')
    .option(
      '--config <file>',
      'Read options from this file (default: license-compass.json or "licenseCompass" in package.json, if there is one)',
    )
    .option('--no-config', 'Read no config file')
    .option(
      '--format <list>',
      'Reports to write besides the JSON: csv, html, junit, markdown (comma-separated), or "all"',
    )
    .option(
      '--outputDir <folder>',
      'Where to put the results (default: npm_licenses inside the project)',
    )
    .option(
      '--ci',
      "For build pipelines: write the reports straight into the output folder, replacing the last run's, and copy no license files",
    )
    .option('--noLicenseFiles', 'Do not copy the license files into licenses/ next to the reports')
    .option('--production', 'Skip devDependencies and anything only they need')
    .option(
      '--failOn <list>',
      'Exit 1 if a package has one of these licenses, e.g. "GPL-3.0;AGPL-3.0"',
    )
    .option(
      '--onlyAllow <list>',
      'Exit 1 unless every package\'s license is covered, e.g. "MIT;ISC"',
    )
    .option('--excludePrivatePackages', 'Leave out packages marked "private": true')
    .option(
      '--excludePackages <list>',
      'Leave out packages by full name: "name", "name@major" or "name@version", separated by ";"',
    )
    .option('--clarificationsFile <file>', 'JSON file that states licenses the tool cannot detect')
    .option(
      '--allowIncomplete',
      'Write the report even if some dependencies are missing or unreadable (prints a warning)',
    )
    .option('--isExcel', 'Same as --format csv')
    .option('--isHtml', 'Same as --format html')
    .option('--isJunit', 'Same as --format junit')
    .option('--isMarkdown', 'Same as --format markdown')
    .addHelpText('after', HELP_AFTER)
    .exitOverride()
    .configureOutput({ writeErr: () => {} }); // the caller prints errors, once, in its own format
}

/**
 * Turns parsed CLI options into run() options. An option that wasn't given stays undefined (lists too),
 * so the config file's value applies.
 */
export function toRunOptions(cli: CliOptions): RunOptions {
  if (!cli.path) throw new Error('--path is required (the folder with package.json)');
  const list = (value?: string) => (value === undefined ? undefined : toList(value));
  return {
    path: cli.path,
    config: cli.config ?? true,
    isExcel: cli.isExcel,
    isHtml: cli.isHtml,
    isJunit: cli.isJunit,
    isMarkdown: cli.isMarkdown,
    formats: cli.format as RunOptions['formats'] | undefined, // checked by run()
    outputDir: cli.outputDir,
    ci: cli.ci,
    licenseFiles: cli.noLicenseFiles ? false : undefined,
    allowIncomplete: cli.allowIncomplete,
    production: cli.production,
    excludePrivatePackages: cli.excludePrivatePackages,
    excludePackages: list(cli.excludePackages),
    clarificationsFile: cli.clarificationsFile,
    failOn: list(cli.failOn),
    onlyAllow: list(cli.onlyAllow),
  };
}
