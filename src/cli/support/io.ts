import { mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { MAX_INPUT_LENGTH } from '../../core/notices/input';
import { printableLines } from '../../core/safe-text';
import { CliError } from './errors';

export function readInputFile(path: string): string {
  try {
    // checked before reading, so a huge file is never held in memory
    if (statSync(path).size > MAX_INPUT_LENGTH) {
      throw new CliError(
        `${path} is too large to read: the limit is ${MAX_INPUT_LENGTH / 1024 / 1024} MB`,
      );
    }
    return readFileSync(path, 'utf-8');
  } catch (error) {
    if (error instanceof CliError) throw error;
    const code = (error as NodeJS.ErrnoException).code;
    if (code === 'ENOENT') throw new CliError(`No such file: ${path}`);
    if (code === 'EISDIR') throw new CliError(`${path} is a directory, not a file`);
    throw new CliError(`Could not read ${path}: ${(error as Error).message}`);
  }
}

export function writeOutputFile(path: string, data: Uint8Array | string): void {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, data);
}

/** Prints to stdout. The text quotes values from input files, so it is made safe for a terminal. */
export function print(text = ''): void {
  console.log(printableLines(text));
}
