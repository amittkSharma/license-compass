// A notices file comes from outside: a supplier, a pull request, a file picker in the browser. These limits
// keep a hostile or broken one from exhausting memory or the stack, here or in the libraries that read it.

/** Largest file read, in characters. The SBOM of a large monorepo is a few MB; 64 MB leaves room. */
export const MAX_INPUT_LENGTH = 64 * 1024 * 1024;
/** Deepest nesting of JSON objects and arrays. SPDX and CycloneDX files nest a dozen levels at most. */
export const MAX_JSON_DEPTH = 100;

/** Keys dropped while parsing: merging an object that has them can change every object's prototype. */
const UNSAFE_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

const tooLarge = (text: string): string | undefined =>
  text.length > MAX_INPUT_LENGTH
    ? `The file is too large to read: ${Math.ceil(text.length / 1024 / 1024)} MB, the limit is ${MAX_INPUT_LENGTH / 1024 / 1024} MB`
    : undefined;

/** How deeply the JSON text nests, counted without parsing it (strings skipped), stopping past the limit. */
function tooDeep(text: string): string | undefined {
  let depth = 0;
  let inString = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inString) {
      if (c === '\\') i++;
      else if (c === '"') inString = false;
    } else if (c === '"') inString = true;
    else if (c === '{' || c === '[') {
      if (++depth > MAX_JSON_DEPTH) {
        return `The file nests deeper than ${MAX_JSON_DEPTH} levels, so it is not read`;
      }
    } else if (c === '}' || c === ']') depth--;
  }
  return undefined;
}

/** Why a notices file is not read, or undefined when it is within the limits. */
export const inputProblem = (text: string, kind: 'json' | 'text'): string | undefined =>
  tooLarge(text) ?? (kind === 'json' ? tooDeep(text) : undefined);

/** Throws when the file is beyond the limits (see `inputProblem`). */
export function checkInput(text: string, kind: 'json' | 'text'): void {
  const problem = inputProblem(text, kind);
  if (problem) throw new Error(problem);
}

/** `JSON.parse` within the limits, without `__proto__`, `constructor` or `prototype` keys. */
export function parseJsonInput(text: string): unknown {
  checkInput(text, 'json');
  return JSON.parse(text, (key, value) => (UNSAFE_KEYS.has(key) ? undefined : value));
}
