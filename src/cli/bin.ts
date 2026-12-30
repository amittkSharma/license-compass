import { CommanderError } from 'commander';
import packageJson from '../../package.json' with { type: 'json' };
import { runProjects } from '../node/projects';
import { exitCodeFor } from './exit-codes';
import { buildProgram, type CliOptions, projectsOf, toRunOptions } from './program';

process.title = 'license-compass';

/** Commander's own messages start with "error: "; ours don't, so every error reads `Error: ...`. */
const messageOf = (err: unknown): string =>
  err instanceof Error ? err.message.replace(/^error: /, '') : String(err);

async function main(): Promise<void> {
  const program = buildProgram(packageJson.version);
  try {
    program.parse(process.argv);
    const options = program.opts<CliOptions>();
    await runProjects(projectsOf(program.args, options), toRunOptions(options));
  } catch (err) {
    const code = exitCodeFor(err);
    if (code !== 0) {
      console.error(`Error: ${messageOf(err)}`);
      if (err instanceof CommanderError)
        console.error('Run license-compass --help for the options.');
    }
    process.exitCode = code;
  }
}

main();
