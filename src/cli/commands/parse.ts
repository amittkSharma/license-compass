import type { Command } from 'commander';
import { printableJson } from '../../core/safe-text';
import { print, writeOutputFile } from '../support/io';
import { addFormatOption, loadDocument } from '../support/load';

interface ParseOptions {
  format: string;
  sectionDelimiter?: string;
  out?: string;
}

export function registerParseCommand(program: Command): void {
  const command = program
    .command('parse <file>')
    .summary('Read an SBOM or notices file and print it as JSON')
    .description(
      'Read an SBOM or notices file and print what was read from it as JSON, in the same shape for ' +
        'every format: handy for jq, for a script of your own, or to see exactly what the reader found.',
    );
  addFormatOption(command);
  command
    .option('-o, --out <path>', 'Write to this file instead of the terminal')
    .action((file: string, options: ParseOptions) => {
      const { document } = loadDocument(file, options.format, {
        sectionDelimiter: options.sectionDelimiter,
      });
      if (options.out) {
        writeOutputFile(options.out, `${JSON.stringify(document, null, 2)}\n`);
        print(`Wrote ${document.components.length} component(s) to ${options.out}`);
      } else {
        process.stdout.write(`${printableJson(document)}\n`);
      }
    });
}
