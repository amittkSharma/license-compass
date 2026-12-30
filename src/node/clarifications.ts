import { readFileSync } from 'node:fs';

/**
 * Reads the clarifications file and returns its keys (`name@version`). Fails early, with a clear message,
 * on a file the scanner would silently ignore (unreadable, invalid JSON) or would answer by ending the
 * whole process (an entry with a `checksum` that doesn't match).
 */
export function readClarificationKeys(file: string): string[] {
  let data: unknown;
  try {
    data = JSON.parse(readFileSync(file, 'utf8'));
  } catch (err) {
    throw new Error(`Cannot read clarifications file ${file}: ${err}`);
  }
  if (typeof data !== 'object' || data === null || Array.isArray(data)) {
    throw new Error(`Clarifications file ${file} must be a JSON object keyed by "name@version"`);
  }
  for (const [key, entry] of Object.entries(data)) {
    if (typeof entry !== 'object' || entry === null || Array.isArray(entry)) {
      throw new Error(`Clarifications file ${file}: entry "${key}" must be an object`);
    }
    if ('checksum' in entry) {
      throw new Error(
        `Clarifications file ${file}: entry "${key}" uses "checksum", which is not supported (a mismatch would terminate the process); remove it`,
      );
    }
  }
  return Object.keys(data);
}

/**
 * The scanner's exclusion rule, for a clarification key: `name` matches that package only (not `name-other`),
 * `name@4` or `name@4.1.0` match the versions that start with it.
 */
const isExcludedBy = (pattern: string, name: string, key: string): boolean =>
  pattern.lastIndexOf('@') > 0 ? key.startsWith(pattern) : name === pattern;

/**
 * The scanner silently ignores a clarification that matches nothing, so a mistyped name, or a version
 * left behind by an upgrade, would quietly stop correcting a license. Returns one warning per such entry.
 */
export function unusedClarifications(
  keys: string[],
  installed: Iterable<string>,
  excludePackages: string[] = [],
): string[] {
  const exact = new Set(installed);
  const names = new Set([...exact].map((key) => key.slice(0, key.lastIndexOf('@'))));
  const warnings: string[] = [];
  for (const key of keys) {
    const at = key.lastIndexOf('@');
    const name = at > 0 ? key.slice(0, at) : key;
    const version = at > 0 ? key.slice(at + 1) : '';
    if (excludePackages.some((pattern) => isExcludedBy(pattern, name, key))) {
      warnings.push(
        `Warning: clarification "${key}" applies to a package left out by excludePackages, so it has no effect`,
      );
      continue;
    }
    // ponytail: a range key ("pako@^1.0.0") counts as used when any version of the package is
    // installed; checking the range itself needs semver, which is kept out of the dependencies
    const used = /^\d+\.\d+\.\d+([-+].*)?$/.test(version) ? exact.has(key) : names.has(name);
    if (!used) {
      warnings.push(
        `Warning: clarification "${key}" matched no installed package; remove it, or check the name and version`,
      );
    }
  }
  return warnings;
}
