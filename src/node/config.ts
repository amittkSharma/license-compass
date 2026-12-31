import { existsSync, readFileSync } from 'node:fs';
import { basename, dirname, join, relative, resolve, sep } from 'node:path';
import { checkExceptions } from '../core/exceptions';
import { readPackageJson, realPath } from './fs';
import { GATE_CONFIG_FILE, isGateConfig, translateGateConfig } from './gate-config';
import type { Log, RunOptions } from './options';
import { findWorkspaceRoot } from './workspaces';

export const CONFIG_FILE = 'license-compass.json';
const PACKAGE_KEY = 'licenseCompass';
/** npm-license-tracker's names, still read so a project can switch tools without touching its config */
const OLD_CONFIG_FILE = 'license-tracker.json';
const OLD_PACKAGE_KEY = 'licenseTracker';

/** What each config option must be; the names are the CLI's. */
const KINDS = {
  format: 'format',
  outputDir: 'path',
  clarificationsFile: 'path',
  ci: 'boolean',
  licenseFiles: 'boolean',
  production: 'boolean',
  excludePrivatePackages: 'boolean',
  allowIncomplete: 'boolean',
  failOn: 'list',
  onlyAllow: 'list',
  excludePackages: 'list',
  exceptions: 'exceptions',
} as const;

export type ConfigOptions = Pick<RunOptions, Exclude<keyof typeof KINDS, 'format'> | 'formats'>;

export interface LoadedConfig {
  /** Where the options came from, relative to the scanned folder, for the run summary */
  label: string;
  options: ConfigOptions;
  /** Set when the config uses npm-license-tracker's name: the name to use instead */
  renameTo?: string;
  /** Set for license-compliance-gate's policy file: where the translation differs from the gate */
  fromGate?: { differences: string[] };
}

/** Edit distance, for "Did you mean" on a mistyped option name. */
function distance(a: string, b: string): number {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) {
      next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    row = next;
  }
  return row[b.length];
}

/** Checks a config object and turns it into run() options; relative paths resolve against `baseDir`. */
function parse(data: unknown, label: string, baseDir: string): ConfigOptions {
  const fail = (message: string): never => {
    throw new Error(`${label}: ${message}`);
  };
  if (typeof data !== 'object' || data === null || Array.isArray(data)) {
    return fail('must be a JSON object, such as { "onlyAllow": ["@permissive"] }');
  }
  const options: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(data)) {
    if (!Object.hasOwn(KINDS, key)) {
      const close = Object.keys(KINDS).find(
        (known) => known.toLowerCase() === key.toLowerCase() || distance(known, key) <= 2,
      );
      fail(
        `unknown option "${key}".${close ? ` Did you mean "${close}"?` : ''} Known options: ${Object.keys(KINDS).join(', ')}`,
      );
    }
    const kind = KINDS[key as keyof typeof KINDS];
    const isList = Array.isArray(value) && value.every((item) => typeof item === 'string');
    if (kind === 'boolean' && typeof value !== 'boolean') fail(`"${key}" must be true or false`);
    if (kind === 'list' && !isList) fail(`"${key}" must be a list of strings, such as ["MIT"]`);
    // an empty rule list turns the license check off without a word; in a shared file that must be deliberate
    if (
      (key === 'failOn' || key === 'onlyAllow') &&
      !(value as string[]).some((item) => item.trim())
    ) {
      fail(`"${key}" is empty, so it would check nothing: list at least one license, or remove it`);
    }
    if (kind === 'path' && typeof value !== 'string') fail(`"${key}" must be a string`);
    if (kind === 'format' && value !== 'all' && !isList) {
      fail(`"${key}" must be "all" or a list, such as ["html", "csv"]`);
    }
    if (kind === 'exceptions') {
      try {
        options.exceptions = checkExceptions(value);
      } catch (err) {
        fail((err as Error).message);
      }
      continue;
    }
    if (kind === 'format') options.formats = value;
    else options[key] = kind === 'path' ? resolve(baseDir, value as string) : value;
  }
  return options as ConfigOptions;
}

const readJson = (file: string): unknown => {
  try {
    return JSON.parse(readFileSync(file, 'utf8'));
  } catch (err) {
    throw new Error(`Cannot read config file ${file}: ${err}`);
  }
};

/** One place a folder can hold a config: a file of its own, or a key in package.json. */
interface ConfigSource {
  label: string;
  data: () => unknown;
  renameTo?: string;
  gate?: boolean;
}

/** The options a config holds, translated first when it is license-compliance-gate's policy. */
function load(source: ConfigSource, baseDir: string): LoadedConfig {
  const { label, renameTo } = source;
  const data = source.data();
  if (!source.gate) return { label, options: parse(data, label, baseDir), renameTo };
  const { options, differences } = translateGateConfig(data, label);
  return { label, options, fromGate: { differences } };
}

/** The config sources found in `dir`. */
function sourcesIn(dir: string, name: (file: string) => string): ConfigSource[] {
  const manifest = readPackageJson(dir) as Record<string, unknown> | undefined;
  const sources: ConfigSource[] = [];
  for (const [file, renameTo] of [
    [CONFIG_FILE, undefined],
    [OLD_CONFIG_FILE, CONFIG_FILE],
  ] as const) {
    const path = join(dir, file);
    if (existsSync(path)) sources.push({ label: name(path), data: () => readJson(path), renameTo });
  }
  const gatePath = join(dir, GATE_CONFIG_FILE);
  if (existsSync(gatePath)) {
    sources.push({ label: name(gatePath), data: () => readJson(gatePath), gate: true });
  }
  for (const [key, renameTo] of [
    [PACKAGE_KEY, undefined],
    [OLD_PACKAGE_KEY, `"${PACKAGE_KEY}"`],
  ] as const) {
    if (manifest?.[key] !== undefined) {
      sources.push({
        label: `${name(join(dir, 'package.json'))} (${key})`,
        data: () => manifest[key],
        renameTo,
      });
    }
  }
  return sources;
}

/**
 * The options from a config file: `config` names one, or with `true` it is looked for in `path`, then in
 * the workspace root `path` belongs to (never further up). Either `license-compass.json` or a
 * `"licenseCompass"` key in package.json (npm-license-tracker's names work too, and so does
 * license-compliance-gate's `compliance.config.json`, translated); the first folder that has one wins, and a
 * folder with more than one is an error.
 */
export function loadConfig(path: string, config: true | string): LoadedConfig | undefined {
  const name = (file: string) =>
    relative(realPath(path), realPath(file)).split(sep).join('/') || file;
  if (config !== true) {
    const file = resolve(config);
    const data = readJson(file);
    const gate = basename(file) === GATE_CONFIG_FILE || isGateConfig(data);
    return load({ label: name(file), data: () => data, gate }, dirname(file));
  }
  const root = findWorkspaceRoot(path);
  for (const dir of root ? [path, root] : [path]) {
    const sources = sourcesIn(dir, name);
    if (sources.length > 1) {
      throw new Error(
        `${dir} has more than one config (${sources.map((s) => s.label).join(', ')}): keep one`,
      );
    }
    const [source] = sources;
    if (source) return load(source, dir);
  }
  return undefined;
}

/**
 * The options in effect: those given, then the config file's for any left out. A config with another
 * tool's name or format gets a notice on `log`.
 */
export function withConfig(
  given: RunOptions,
  log: Log,
): { options: RunOptions; config?: LoadedConfig } {
  const config = given.config ? loadConfig(given.path, given.config) : undefined;
  if (config?.renameTo) {
    log.warn(
      `Notice: ${config.label} has npm-license-tracker's name; rename it to ${config.renameTo}`,
    );
  }
  if (config?.fromGate) {
    log.warn(
      `Notice: ${config.label} is license-compliance-gate's policy, read as ${JSON.stringify(config.options)}; put that in license-compass.json instead`,
    );
    for (const difference of config.fromGate.differences) log.warn(`  ${difference}`);
  }

  const set = Object.entries(given).filter(([, value]) => value !== undefined);
  return {
    options: { ...config?.options, ...Object.fromEntries(set), path: given.path },
    config,
  };
}
