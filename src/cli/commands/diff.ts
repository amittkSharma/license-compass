import { type Command, Option } from 'commander';
import { diffNotices } from '../../core/notices/diff';
import { FORMAT_IDS, type NoticesFileFormat } from '../../core/notices/pipeline';
import { printableJson } from '../../core/safe-text';
import { color } from '../support/color';
import { CliError } from '../support/errors';
import { print } from '../support/io';
import { loadDocument } from '../support/load';

interface DiffOptions {
  format?: NoticesFileFormat;
  beforeFormat?: NoticesFileFormat;
  afterFormat?: NoticesFileFormat;
  sectionDelimiter?: string;
  json?: boolean;
  failOnChange?: boolean;
}

function componentLine(name: string, version: string | undefined): string {
  return `${name}@${version ?? '?'}`;
}

export function registerDiffCommand(program: Command): void {
  program
    .command('diff <before> <after>')
    .summary('Compare two SBOM or notices files: what was added, removed or changed')
    .description(
      'Compare two SBOM or notices files, say of two releases: which packages were added, removed or ' +
        'changed, and whether a new version also brought a new license. With --fail-on-change it is a check for CI.',
    )
    .addOption(
      new Option('-f, --format <format>', 'The format of both files')
        .choices(FORMAT_IDS)
        .conflicts(['beforeFormat', 'afterFormat']),
    )
    .addOption(
      new Option('--before-format <format>', 'The format of <before>, if they differ').choices(
        FORMAT_IDS,
      ),
    )
    .addOption(
      new Option('--after-format <format>', 'The format of <after>, if they differ').choices(
        FORMAT_IDS,
      ),
    )
    .option(
      '--section-delimiter <pattern>',
      'For Black Duck files: the regular expression of the line between two packages',
    )
    .option('--json', 'Print the full comparison as JSON')
    .option('--fail-on-change', 'Exit with 1 if anything was added, removed or changed')
    .action((before: string, after: string, options: DiffOptions) => {
      const beforeFormat = options.format ?? options.beforeFormat;
      const afterFormat = options.format ?? options.afterFormat;
      if (!beforeFormat || !afterFormat) {
        throw new CliError('specify --format, or both --before-format and --after-format');
      }

      const beforeDoc = loadDocument(before, beforeFormat, {
        sectionDelimiter: options.sectionDelimiter,
      }).document;
      const afterDoc = loadDocument(after, afterFormat, {
        sectionDelimiter: options.sectionDelimiter,
      }).document;

      const diff = diffNotices(beforeDoc, afterDoc);

      if (options.json) {
        console.log(printableJson(diff));
      } else {
        print(color.bold(`Added (${diff.added.length})`));
        for (const c of diff.added) {
          print(color.green(`  + ${componentLine(c.name, c.version)}`));
        }

        print(color.bold(`Removed (${diff.removed.length})`));
        for (const c of diff.removed) {
          print(color.red(`  - ${componentLine(c.name, c.version)}`));
        }

        print(color.bold(`Changed (${diff.changed.length})`));
        for (const change of diff.changed) {
          const licenseNote = change.licensesChanged ? color.yellow(' (license changed)') : '';
          print(
            `  ~ ${change.name}: ${change.before.version ?? '?'} → ${change.after.version ?? '?'}${licenseNote}`,
          );
        }

        print(color.dim(`Unchanged: ${diff.unchanged.length}`));
      }

      const changed = diff.added.length + diff.removed.length + diff.changed.length > 0;
      if (options.failOnChange && changed) {
        process.exitCode = 1;
      }
    });
}
