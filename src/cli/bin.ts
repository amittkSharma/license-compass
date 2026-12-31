import { CommanderError } from 'commander';
import packageJson from '../../package.json' with { type: 'json' };
import { printableLines } from '../core/safe-text';
import { drift } from '../node/drift';
import { toList } from '../node/options';
import { runProjects } from '../node/projects';
import { exitCodeFor } from './exit-codes';
import { buildProgram, projectsOf, toRunOptions } from './program';

process.title = 'license-compass';

/** Commander's own messages start with "error: "; ours don't, so every error reads `Error: ...`. */
const messageOf = (err: unknown): string =>
  err instanceof Error ? err.message.replace(/^error: /, '') : String(err);

const program = buildProgram(packageJson.version, {
  scan: (folders, options) => runProjects(projectsOf(folders, options), toRunOptions(options)),
  drift: (folder, options) =>
    drift({
      path: folder ?? options.path ?? '.',
      config: options.config ?? true,
      production: options.production,
      excludePrivatePackages: options.excludePrivatePackages,
      excludePackages:
        options.excludePackages === undefined ? undefined : toList(options.excludePackages),
      clarificationsFile: options.clarificationsFile,
      allowIncomplete: options.allowIncomplete,
      baseline: options.baseline,
      updateBaseline: options.updateBaseline,
      failOnChange: options.failOnChange,
    }),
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
