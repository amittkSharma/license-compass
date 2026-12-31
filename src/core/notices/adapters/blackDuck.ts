import type { Component, NoticesDocument } from '../types';

export interface BlackDuckAdapterOptions {
  /** The line between sections, if the report template uses another than `==========` */
  sectionDelimiter?: RegExp;
}

const DEFAULT_DELIMITER = /^={10,}\s*$/m;
const NAME_VERSION_LINE = /^(.+?)\s+([\w][\w.+-]*)$/;
const LICENSE_LINE = /^License:\s*(.+)$/im;
const COPYRIGHT_LINE = /^(copyright\s.+)$/im;

/**
 * Reads Black Duck's plain-text Notices Report: sections between divider lines, a header section with
 * `<name> <version>` and `License: <name>`, then a body with the copyright lines and license text.
 * The layout is not a published standard; this follows the common template.
 */
export function parseBlackDuckNotices(
  input: string,
  options: BlackDuckAdapterOptions = {},
): NoticesDocument {
  const delimiter = options.sectionDelimiter ?? DEFAULT_DELIMITER;
  const parts = input
    .split(delimiter)
    .map((part) => part.trim())
    .filter((part) => part.length > 0);

  const components: Component[] = [];

  for (let i = 0; i < parts.length; i += 1) {
    const header = parts[i];
    const licenseLineMatch = LICENSE_LINE.exec(header);
    if (!licenseLineMatch) continue;

    const nameVersionLine = header.split(/\r?\n/, 1)[0].trim();
    const headerMatch = NAME_VERSION_LINE.exec(nameVersionLine);
    const name = headerMatch?.[1] ?? nameVersionLine;
    const version = headerMatch?.[2];
    const licenseName = licenseLineMatch[1].trim();

    const body = parts[i + 1] ?? '';
    const copyrightText = COPYRIGHT_LINE.exec(body)?.[1];
    // copyright lines are kept out of the license text, and only the first becomes the notice
    const licenseText = body
      .split(/\r?\n/)
      .filter((line) => !COPYRIGHT_LINE.test(line))
      .join('\n')
      .trim();

    components.push({
      name,
      version,
      licenses: [{ id: licenseName, name: licenseName, text: licenseText || undefined }],
      copyrights: copyrightText ? [{ text: copyrightText.trim() }] : [],
    });

    i += 1; // the body
  }

  return { source: 'black-duck', components };
}
