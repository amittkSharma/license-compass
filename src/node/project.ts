import { basename, join, resolve } from 'node:path';
import { packageKey, readJsonOrUndefined } from './fs';

/** A dependency as package.json declares it. */
export interface DeclaredDependency {
  name: string;
  /** The range as written: `^1.2.0`, `~2`, `latest`, `npm:other@1`, ... */
  version: string;
  /** `name@range` without a leading `^` / `~`; compared with the scanner's `name@version` keys */
  label: string;
  /** `optionalDependency` and `peerDependency` may legitimately be absent from node_modules */
  type: 'dependency' | 'devDependency' | 'optionalDependency' | 'peerDependency';
}

/** What the scan needs from the project's own package.json. */
export interface ProjectInfo {
  /** The project's `name` (its folder name when package.json has none) */
  name: string;
  /** The scanner's key for the project itself (`name@version`), when it has both */
  rootKey?: string;
  declared: DeclaredDependency[];
}

/** Only a plain `name: "range"` object is a dependency list; anything else in package.json is ignored. */
const entriesOf = (value: unknown): [string, string][] =>
  value && typeof value === 'object' && !Array.isArray(value)
    ? Object.entries(value).filter((e): e is [string, string] => typeof e[1] === 'string')
    : [];

/** Every dependency a package.json declares, from its four dependency lists. */
export function declaredDependencies(manifest: Record<string, unknown>): DeclaredDependency[] {
  const lists: [DeclaredDependency['type'], unknown][] = [
    ['dependency', manifest.dependencies],
    ['devDependency', manifest.devDependencies],
    ['optionalDependency', manifest.optionalDependencies],
    ['peerDependency', manifest.peerDependencies],
  ];
  return lists.flatMap(([type, list]) =>
    entriesOf(list).map(([name, version]) => ({
      name,
      version,
      label: `${name}@${version.replace(/^[\^~]/, '')}`,
      type,
    })),
  );
}

const readManifest = (dir: string): unknown => readJsonOrUndefined(join(dir, 'package.json'));

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** What the package.json in `dir` declares; nothing when it is missing or unreadable. */
export function declaredIn(dir: string): DeclaredDependency[] {
  const manifest = readManifest(dir);
  return isObject(manifest) ? declaredDependencies(manifest) : [];
}

/** Reads the scanned project's own package.json; fails when there is none or it isn't a JSON object. */
export function readProject(path: string): ProjectInfo {
  const manifest = readManifest(path);
  if (!isObject(manifest)) {
    throw new Error(
      `Not able to read the package file: ${path}/package.json (it must hold a JSON object)`,
    );
  }
  const name = typeof manifest.name === 'string' && manifest.name ? manifest.name : undefined;
  return {
    name: name ?? basename(resolve(path)),
    rootKey: name && manifest.version ? packageKey({ name, version: manifest.version }) : undefined,
    declared: declaredDependencies(manifest),
  };
}
