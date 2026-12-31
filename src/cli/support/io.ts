import { mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { MAX_INPUT_LENGTH } from '../../core/notices/input';
import { printableLines } from '../../core/safe-text';
import { CliError } from './errors';

/** Reads a file as UTF-8 text, turning a missing/unreadable file into a friendly `CliError`. */
export function readInputFile(path: string): string {
  try {
    // checked before reading: the limit is there so that a huge file is never held in memory
    if (statSync(path).size > MAX_INPUT_LENGTH) {
      throw new CliError(
        `${path} is too large to read: the limit is ${MAX_INPUT_LENGTH / 1024 / 1024} MB`,
      );
    }
    return readFileSync(path, 'utf-8');
  } catch (error) {
    if (error instanceof CliError) throw error;
    const code = (error as NodeJS.ErrnoException).code;
    if (code === 'ENOENT') {
      throw new CliError(`No such file: ${path}`);
    }
    if (code === 'EISDIR') {
      throw new CliError(`${path} is a directory, not a file`);
    }
    throw new CliError(`Could not read ${path}: ${(error as Error).message}`);
  }
}

/** Writes bytes to a file, creating any missing parent directories first. */
export function writeOutputFile(path: string, data: Uint8Array | string): void {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, data);
}

/** Prints to stdout with the values read from a file made safe for a terminal or build log (safe-text.ts). */
export function print(text = ''): void {
  console.log(printableLines(text));
}
