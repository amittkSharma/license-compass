import { isLinkable } from '../core/report-model';

/** One package in a third-party notices file. */
export interface NoticeEntry {
  name: string;
  version: string;
  licenses: string;
  /** Where the source is, when the package says */
  url?: string;
  /** The package's license file, as it is */
  licenseText?: string;
  /** Its NOTICE file: Apache-2.0 requires passing that on with the software */
  noticeText?: string;
}

export type NoticesFormat = 'text' | 'markdown';

const RULE = '='.repeat(80);

/** A Markdown code fence longer than any run of backticks in the text, so the text can't close it. */
const fence = (text: string): string =>
  '`'.repeat(Math.max(3, ...(text.match(/`+/g) ?? []).map((run) => run.length + 1)));

const fenced = (text: string): string[] => {
  const f = fence(text);
  return [f, text.trimEnd(), f];
};

/** `*`, `_` and the like in a package name or license are shown, not read as Markdown. */
const escapeMd = (text: string): string => text.replace(/[\\`*_[\]<>#|]/g, '\\$&');

function textEntry(e: NoticeEntry): string[] {
  return [
    RULE,
    `${e.name} ${e.version}`,
    `License: ${e.licenses}`,
    ...(e.url ? [`Source: ${e.url}`] : []),
    '',
    e.licenseText?.trimEnd() ?? 'No license file was found in this package.',
    ...(e.noticeText ? ['', '--- NOTICE ---', '', e.noticeText.trimEnd()] : []),
    '',
  ];
}

function markdownEntry(e: NoticeEntry): string[] {
  return [
    `## ${escapeMd(e.name)} ${escapeMd(e.version)}`,
    '',
    `- License: ${escapeMd(e.licenses)}`,
    ...(e.url ? [`- Source: ${isLinkable(e.url) ? `<${e.url}>` : escapeMd(e.url)}`] : []),
    '',
    ...(e.licenseText ? fenced(e.licenseText) : ['No license file was found in this package.']),
    ...(e.noticeText ? ['', '### NOTICE', '', ...fenced(e.noticeText)] : []),
    '',
  ];
}

/**
 * The third-party notices of a project: every package with its license text and NOTICE file, the file
 * shipped with software so that it meets the attribution terms of its dependencies' licenses.
 */
export function renderNotices(
  project: string,
  entries: NoticeEntry[],
  format: NoticesFormat,
): string {
  const intro = `${project} uses the ${entries.length} open source package(s) below. Their licenses and notices follow.`;
  const lines =
    format === 'markdown'
      ? [
          `# Third-party notices for ${escapeMd(project)}`,
          '',
          intro,
          '',
          ...entries.flatMap(markdownEntry),
        ]
      : [`Third-party notices for ${project}`, '', intro, '', ...entries.flatMap(textEntry)];
  return `${lines.join('\n').trimEnd()}\n`;
}
