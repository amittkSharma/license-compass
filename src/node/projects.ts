import { basename, join, resolve } from 'node:path';
import type { Log, RunOptions, RunResult } from './options';
import { run } from './run';

/** Some of the projects in a run failed; each one's error is kept, so the caller can rank them. */
export class ProjectsFailedError extends Error {
  readonly failures: { path: string; error: unknown }[];

  constructor(failures: { path: string; error: unknown }[], total: number) {
    super(
      `${failures.length} of ${total} projects failed: ${failures.map((f) => f.path).join(', ')}`,
    );
    this.name = 'ProjectsFailedError';
    this.failures = failures;
  }
}

/**
 * Runs each project in turn with the same options, each with its own config file unless `config` names one.
 * A failing project doesn't stop the others: its error is logged and the run goes on, then a
 * `ProjectsFailedError` lists every failure. With `outputDir`, each project writes into a folder of its own
 * there, named after the project folder. A single project runs exactly as `run()` does.
 */
export async function runProjects(
  paths: string[],
  options: Omit<RunOptions, 'path'>,
  log: Log = console,
): Promise<RunResult[]> {
  if (paths.length === 0) throw new Error('No project given');
  if (paths.length === 1) return [await run({ ...options, path: paths[0] }, log)];

  const folders = paths.map((path) => basename(resolve(path)));
  const repeated = folders.find((name, i) => folders.indexOf(name) !== i);
  if (options.outputDir && repeated) {
    throw new Error(
      `Two projects are in folders named "${repeated}", so their reports would share ${join(options.outputDir, repeated)}: run them separately`,
    );
  }

  const results: RunResult[] = [];
  const failures: { path: string; error: unknown }[] = [];
  for (const [i, path] of paths.entries()) {
    log.info(`${i ? '\n' : ''}Project ${i + 1} of ${paths.length}: ${path}`);
    const outputDir = options.outputDir && join(options.outputDir, folders[i]);
    try {
      results.push(await run({ ...options, path, outputDir }, log));
    } catch (error) {
      log.warn(`Error: ${error instanceof Error ? error.message : error}`);
      failures.push({ path, error });
    }
  }
  if (failures.length) throw new ProjectsFailedError(failures, paths.length);
  return results;
}
