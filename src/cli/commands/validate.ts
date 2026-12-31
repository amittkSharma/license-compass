import { type Command, Option } from 'commander';
import { checkFormatMatch, type NoticesFileFormat } from '../../core/notices/pipeline';
import { printableJson } from '../../core/safe-text';
import type { ValidationIssue, ValidationReport } from '../../validation/types';
import { color } from '../support/color';
import { CliError } from '../support/errors';
import { print, readInputFile } from '../support/io';
import { addFormatOption, parseSectionDelimiter } from '../support/load';

interface ValidateOptions {
  format: NoticesFileFormat;
  sectionDelimiter?: string;
  json?: boolean;
  failOn: 'error' | 'warning' | 'never';
}

function formatIssue(issue: ValidationIssue): string {
  const badge = issue.severity === 'error' ? color.red('error') : color.yellow('warning');
  const where =
    issue.line !== null ? color.dim(`${issue.line}:${issue.column ?? 1}`) : color.dim(issue.path);
  return [
    `  ${badge}  ${where}  ${issue.message}`,
    `      ${color.dim('→')} ${issue.suggestion}`,
  ].join('\n');
}

function printHumanReport(report: ValidationReport): void {
  print(`${color.bold(report.format)} — checked against ${report.standard}`);
  print(
    report.valid
      ? color.green(`✓ valid (${report.issueCount} warning${report.issueCount === 1 ? '' : 's'})`)
      : color.red(`✗ invalid (${report.issueCount} issue${report.issueCount === 1 ? '' : 's'})`),
  );
  if (report.issues.length > 0) {
    print();
    for (const issue of report.issues) {
      print(formatIssue(issue));
    }
  }
}

function exitCodeFor(report: ValidationReport, failOn: ValidateOptions['failOn']): number {
  if (failOn === 'never') return 0;
  if (failOn === 'warning') return report.issueCount > 0 ? 1 : 0;
  return report.valid ? 0 : 1;
}

export function registerValidateCommand(program: Command): void {
  const command = program
    .command('validate <file>')
    .summary('Check an SBOM or notices file against its format')
    .description(
      'Check an SBOM or notices file against its format, and list every problem with its line number. ' +
        'SPDX and CycloneDX files are checked against their official JSON Schemas; the other formats, ' +
        'which have no schema, against the rules the reader relies on.',
    );
  addFormatOption(command);
  command
    .addOption(
      new Option('--fail-on <level>', 'What makes the command exit with 1')
        .choices(['error', 'warning', 'never'])
        .default('error'),
    )
    .option('--json', 'Print the full result as JSON')
    .action(async (file: string, options: ValidateOptions) => {
      const raw = readInputFile(file);
      const shapeError = checkFormatMatch(options.format, raw);
      if (shapeError) throw new CliError(shapeError);

      // by package name and on demand: the schemas stay in one file, and other commands never load them
      const { validateByFormat } = await import('license-compass/validation');
      const report = await validateByFormat(options.format, raw, {
        sectionDelimiter: parseSectionDelimiter(options.sectionDelimiter),
      });

      if (options.json) {
        console.log(printableJson(report));
      } else {
        printHumanReport(report);
      }

      process.exitCode = exitCodeFor(report, options.failOn);
    });
}
