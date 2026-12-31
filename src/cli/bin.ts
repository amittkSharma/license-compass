import { CommanderError } from 'commander';
import packageJson from '../../package.json' with { type: 'json' };
import { printableLines } from '../core/safe-text';
import { drift } from '../node/drift';
import { initConfig } from '../node/init';
import { writeNotices } from '../node/notices';
import { runProjects } from '../node/projects';
import { exitCodeFor } from './exit-codes';
import { buildProgram, projectsOf, toProjectScanOptions, toRunOptions } from './program';

process.title = 'license-compass';

/** Commander's own messages start with "error: "; ours don't, so every error reads `Error: ...`. */
const messageOf = (err: unknown): string =>
  err instanceof Error ? err.message.replace(/^error: /, '') : String(err);

/** Messages quote package names and metadata from node_modules: each line is made safe to print. */
const log = {
  info: (line: string) => console.log(printableLines(line)),
  warn: (line: string) => console.warn(printableLines(line)),
};

const program = buildProgram(packageJson.version, {
  scan: (folders, options) => runProjects(projectsOf(folders, options), toRunOptions(options), log),
  drift: (folder, options) =>
    drift(
      {
        ...toProjectScanOptions(folder, options),
        baseline: options.baseline,
        updateBaseline: options.updateBaseline,
        failOnChange: options.failOnChange,
      },
      log,
    ),
  notices: (folder, options) =>
    writeNotices({ ...toProjectScanOptions(folder, options), out: options.out }, log),
  init: (folder, options) => initConfig(toProjectScanOptions(folder, options), log),
});

program.parseAsync(process.argv).catch((err: unknown) => {
  const code = exitCodeFor(err);
  if (code !== 0) {
    // an error can quote a value from a scanned package or a notices file
    console.error(`Error: ${printableLines(messageOf(err))}`);
    if (err instanceof CommanderError) console.error('Run license-compass --help for the options.');
  }
  process.exitCode = code;
});
