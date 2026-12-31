import { extname } from 'node:path';
import { type Command, Option } from 'commander';
import { CliError } from '../support/errors';
import { print, writeOutputFile } from '../support/io';
import { addFormatOption, loadDocument } from '../support/load';
import { loadRiskMapFile } from '../support/riskMap';

type ReportFormat = 'xlsx' | 'json';

interface ReportOptions {
  format: string;
  sectionDelimiter?: string;
  out: string;
  as?: ReportFormat;
  riskMap?: string;
  sheetName?: string;
}

function reportFormatFor(outPath: string, override?: ReportFormat): ReportFormat {
  if (override) return override;
  const ext = extname(outPath).toLowerCase();
  if (ext === '.xlsx') return 'xlsx';
  if (ext === '.json') return 'json';
  throw new CliError(
    `Can't infer a report format from "${outPath}" — pass --as xlsx|json, or use a .xlsx/.json extension`,
  );
}

export function registerReportCommand(program: Command): void {
  const command = program
    .command('report <file>')
    .summary('Export the packages of an SBOM or notices file to Excel or JSON')
    .description(
      'Export the packages of an SBOM or notices file to Excel or JSON: one row each, with name, ' +
        'version, license, risk, author and package URL. The same file as the Export button of the viewer.',
    );
  addFormatOption(command);
  command
    .requiredOption('-o, --out <path>', 'The file to write, such as notices.xlsx or notices.json')
    .addOption(
      new Option(
        '--as <format>',
        'The format, if the file name does not end in .xlsx or .json',
      ).choices(['xlsx', 'json'] satisfies ReportFormat[]),
    )
    .option(
      '--risk-map <path>',
      'A JSON file that moves licenses to another risk tier: {"License-Id": "copyleft"}',
    )
    .option('--sheet-name <name>', 'The worksheet name in an Excel file (default: "Notices")')
    .action(async (file: string, options: ReportOptions) => {
      const { document } = loadDocument(file, options.format, {
        sectionDelimiter: options.sectionDelimiter,
      });
      const licenseRiskMap = options.riskMap ? loadRiskMapFile(options.riskMap) : undefined;
      const reportFormat = reportFormatFor(options.out, options.as);

      const { exportNoticesToExcel, exportNoticesToJson } = await import('../../report');
      const bytes =
        reportFormat === 'xlsx'
          ? await exportNoticesToExcel(document, {
              licenseRiskMap,
              sheetName: options.sheetName,
            })
          : exportNoticesToJson(document, { licenseRiskMap });

      writeOutputFile(options.out, bytes);
      print(`Wrote ${document.components.length} component(s) to ${options.out}`);
    });
}
