// Package metadata and SBOM files are written by strangers. Printed as is, a value could move the cursor and
// overwrite earlier output (ANSI escapes), hide what it says (bidi overrides), or run a CI logging command:
// Azure Pipelines acts on `##vso[...]` anywhere in a line and `##[...]` at its start, GitHub Actions on a line
// starting with `::`. A build log must show such a value, never obey it.

/* biome-ignore-start lint/suspicious/noControlCharactersInRegex: matching control characters is the point */
/** ESC sequences: CSI (`ESC [ ... m`, cursor moves), OSC (`ESC ] ... BEL`, titles and links), and the 2-byte ones */
const ESCAPES = /\x1b(?:\[[0-?]*[ -/]*[@-~]|\][^\x07\x1b]*(?:\x07|\x1b\\)?|[@-_])/g;
/** Colour codes only (`ESC [ 1;31 m`), which the CLI's own output uses */
const COLOURS = /^\x1b\[[0-9;]*m$/;
/** C0 and C1 controls, DEL, the Unicode line and paragraph separators, and bidi overrides */
const CONTROLS = /[\x00-\x1f\x7f-\x9f\u2028\u2029\u202a-\u202e\u2066-\u2069]/g;
/* biome-ignore-end lint/suspicious/noControlCharactersInRegex: matching control characters is the point */

/** An escape sequence or a lone control character, whichever comes first (ESC starts both) */
const UNSAFE = new RegExp(`${ESCAPES.source}|${CONTROLS.source}`, 'g');

/** Breaks the CI logging commands so they print as text: `##vso [`, `## [`, `: :`. */
const defuse = (line: string): string =>
  line.replace(/##(vso)?\[/gi, (_, vso = '') => `##${vso} [`).replace(/^(\s*):(?=:)/, '$1: ');

/** A sequence is removed (it means nothing as text), a control character becomes a space. */
const dropOrSpace = (match: string): string => (match.length > 1 || match === '\x1b' ? '' : ' ');

/**
 * A value that is safe to show on one line of a terminal or a build log: escape sequences removed, every
 * other control character (newlines too) made a space, and CI logging commands broken.
 */
export const printable = (value: string): string => defuse(value.replace(UNSAFE, dropOrSpace));

/**
 * Text that is safe to print line by line, keeping its colour codes and tabs: for output that mixes the
 * CLI's own coloured text with values read from a file.
 */
export const printableLines = (text: string): string =>
  text
    .split('\n')
    .map((line) =>
      defuse(line.replace(UNSAFE, (m) => (COLOURS.test(m) || m === '\t' ? m : dropOrSpace(m)))),
    )
    .join('\n');
