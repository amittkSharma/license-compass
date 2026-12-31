import { Command } from 'commander';
import { POLICY_PRESETS } from '../core/policy';
import { type ProjectScanOptions, type RunOptions, toList } from '../node/options';
import { registerDiffCommand } from './commands/diff';
import { registerListCommand } from './commands/list';
import { registerParseCommand } from './commands/parse';
import { registerReportCommand } from './commands/report';
import { registerValidateCommand } from './commands/validate';
import { setColorEnabled } from './support/color';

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
  license-compass apps/web apps/api --failOn "@strong-copyleft"
  license-compass --path . --production --format html,markdown
  license-compass --path . --failOn "GPL-3.0-only;AGPL-3.0-only"
  license-compass --path . --ci --production --format junit --onlyAllow "@permissive"

License presets, usable in --failOn and --onlyAllow next to your own ids ("@permissive;Python-2.0"):
${presetList}
  (GPL, LGPL and AGPL entries also match their -only and -or-later forms.)

Every run writes to a new folder and prints where (with --ci: always the same folder, npm_licenses by default).

Exit codes:
  0  everything passed
  1  a --failOn / --onlyAllow rule was broken (the reports are written)
  2  the scan is incomplete: a dependency is missing or unreadable (nothing is written)
  3  a wrong option, a broken config file, or another error
With several projects, the most serious of their results (every project is scanned).`;

/** What the commands do; the program only parses. */
export interface Actions {
  scan(folders: string[], options: CliOptions): Promise<unknown>;
  drift(folder: string | undefined, options: CliDriftOptions): Promise<unknown>;
  notices(folder: string | undefined, options: CliNoticesOptions): Promise<unknown>;
  init(folder: string | undefined, options: CliScanOptions): Promise<unknown>;
}

/** The options of a command that scans one project: drift, notices, init. */
export type CliScanOptions = Pick<
  CliOptions,
  | 'path'
  | 'config'
  | 'production'
  | 'excludePrivatePackages'
  | 'excludePackages'
  | 'clarificationsFile'
  | 'allowIncomplete'
>;

export interface CliDriftOptions extends CliScanOptions {
  baseline?: string;
  updateBaseline?: boolean;
  failOnChange?: boolean;
}

export interface CliNoticesOptions extends CliScanOptions {
  out?: string;
}

const withConfigOptions = (command: Command): Command =>
  command
    .option(
      '--config <file>',
      'Read options from this file (default: license-compass.json or "licenseCompass" in package.json, if there is one)',
    )
    .option('--no-config', 'Read no config file');

/** The options that choose what is scanned, shared by every command that scans. */
const withScanOptions = (command: Command): Command =>
  command
    .option('--production', 'Skip devDependencies and anything only they need')
    .option('--excludePrivatePackages', 'Leave out packages marked "private": true')
    .option(
      '--excludePackages <list>',
      'Leave out packages by full name: "name", "name@major" or "name@version", separated by ";"',
    )
    .option('--clarificationsFile <file>', 'JSON file that states licenses the tool cannot detect')
    .option(
      '--allowIncomplete',
      'Go on even if some dependencies are missing or unreadable (prints a warning)',
    );

const DRIFT_HELP = `
Without a baseline, the scan is saved as one and the run passes. Commit the baseline file: a change to it
shows in the code review.

Exit codes:
  0  no license is new since the baseline (or --update-baseline accepted the changes)
  1  a license is new since the baseline (with --fail-on-change: anything changed)
  2  the scan is incomplete: a dependency is missing or unreadable
  3  a wrong option, an unreadable baseline, or another error`;

export function buildProgram(version: string, actions: Actions): Command {
  const program = new Command()
    .name('license-compass')
    .description(
      'Report the licenses of every dependency of a project (npm, Yarn and pnpm), check them against your policy, and write the notices you ship. The commands below also read SBOM files.',
    )
    .version(version)
    .enablePositionalOptions() // so an option after "drift" is the subcommand's
    .option(
      '--no-color',
      'Print no colours (they are off anyway when NO_COLOR is set, or not on a terminal)',
    )
    .argument('[folders...]', 'The projects to scan: folders that have a package.json')
    .option('--path <folder>', 'The project to scan, if no folder is given before the options')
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
    .option(
      '--failOn <list>',
      'Exit 1 if a package has one of these licenses, e.g. "@strong-copyleft" or "GPL-3.0-only"',
    )
    .option(
      '--onlyAllow <list>',
      'Exit 1 unless every package\'s license is covered, e.g. "MIT;ISC"',
    );
  withScanOptions(withConfigOptions(program))
    .option('--isExcel', 'Same as --format csv')
    .option('--isHtml', 'Same as --format html')
    .option('--isJunit', 'Same as --format junit')
    .option('--isMarkdown', 'Same as --format markdown')
    .addHelpText('after', HELP_AFTER)
    .action(async (folders: string[], options: CliOptions) => {
      await actions.scan(folders, options);
    });

  withScanOptions(
    withConfigOptions(program.command('drift'))
      .description(
        'Compare the dependencies with a saved baseline: fail when a license is new since then',
      )
      .argument('[folder]', 'The project (default: --path, or the current folder)')
      .option('--path <folder>', 'The project, if no folder is given')
      .option(
        '--baseline <file>',
        'The baseline file (default: license-compass.baseline.json in the project)',
      )
      .option('--update-baseline', 'Accept the changes: save this scan as the baseline')
      .option('--fail-on-change', 'Fail on any change, not only on a new license'),
  )
    .addHelpText('after', DRIFT_HELP)
    .action(async (folder: string | undefined, options: CliDriftOptions) => {
      await actions.drift(folder, options);
    });

  withScanOptions(
    withConfigOptions(program.command('notices'))
      .description(
        'Write the third-party notices to ship with your software: every dependency with its license text and NOTICE file',
      )
      .argument('[folder]', 'The project (default: --path, or the current folder)')
      .option('--path <folder>', 'The project, if no folder is given')
      .option(
        '--out <file>',
        'The file to write (default: THIRD_PARTY_NOTICES.txt in the project); a .md file is written as Markdown',
      ),
  )
    .addHelpText(
      'after',
      '\nUsually run with --production: only the packages your software needs at run time ship with it.',
    )
    .action(async (folder: string | undefined, options: CliNoticesOptions) => {
      await actions.notices(folder, options);
    });

  withScanOptions(
    program
      .command('init')
      .description(
        'Write a license-compass.json that allows every license in use today, so that a new one fails the run',
      )
      .argument('[folder]', 'The project (default: --path, or the current folder)')
      .option('--path <folder>', 'The project, if no folder is given'),
  ).action(async (folder: string | undefined, options: CliScanOptions) => {
    await actions.init(folder, options);
  });

  // SBOM and notices files (SPDX, CycloneDX, Black Duck, generate-license-file, a scan's JSON)
  registerValidateCommand(program);
  registerParseCommand(program);
  registerListCommand(program);
  registerReportCommand(program);
  registerDiffCommand(program);
  program.hook('preAction', (root) => {
    // only ever turns colour off: without --no-color the terminal check in color.ts decides
    if (root.opts().color === false) setColorEnabled(false);
  });

  for (const command of [program, ...program.commands]) {
    command.exitOverride().configureOutput({ writeErr: () => {} }); // the caller prints errors, once
  }
  return program;
}

/** The projects to scan: the folders given, then `--path`. */
export function projectsOf(folders: string[], cli: CliOptions): string[] {
  const paths = cli.path ? [...folders, cli.path] : folders;
  if (!paths.length) {
    throw new Error(
      '--path is required (the folder with package.json), or give the folders to scan',
    );
  }
  return paths;
}

/** The project and scan options of a command that scans one project: drift, notices, init. */
export function toProjectScanOptions(
  folder: string | undefined,
  cli: CliScanOptions,
): ProjectScanOptions {
  return {
    path: folder ?? cli.path ?? '.',
    config: cli.config ?? true,
    production: cli.production,
    excludePrivatePackages: cli.excludePrivatePackages,
    excludePackages: cli.excludePackages === undefined ? undefined : toList(cli.excludePackages),
    clarificationsFile: cli.clarificationsFile,
    allowIncomplete: cli.allowIncomplete,
  };
}

/**
 * Turns parsed CLI options into run() options. An option that wasn't given stays undefined (lists too),
 * so the config file's value applies.
 */
export function toRunOptions(cli: CliOptions): Omit<RunOptions, 'path'> {
  const list = (value?: string) => (value === undefined ? undefined : toList(value));
  return {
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
