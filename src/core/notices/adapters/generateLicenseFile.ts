import type { Component, LicenseInfo, NoticesDocument } from '../types';
import { guessLicenseIdFromText } from './licenseTextHeuristics';

const SEPARATOR_LINE = /^-{5,}\s*$/m;
// Written before the first block with no separator after it, and again at the end, so it is removed
// before splitting rather than skipped as a block.
const CREDIT_BANNER =
  /This file was generated with the generate-license-file npm package!\r?\nhttps:\/\/www\.npmjs\.com\/package\/generate-license-file/gi;
const DEPENDENCY_LINE = /^\s*-\s+(.+)$/gm;
const LICENSE_HEADING = /contains? the following license:/i;
const NOTICES_HEADING = /with the following notices:/i;

function splitNameVersion(entry: string): { name: string; version?: string } {
  const trimmed = entry.trim();
  const at = trimmed.lastIndexOf('@');
  if (at <= 0) return { name: trimmed };
  return { name: trimmed.slice(0, at), version: trimmed.slice(at + 1) };
}

/**
 * Reads the text output of the `generate-license-file` npm package, one component per dependency.
 * The file has license texts but no ids, so the id is guessed from the text (`guessLicenseIdFromText`).
 */
export function parseGenerateLicenseFileText(input: string): NoticesDocument {
  const blocks = input
    .replace(CREDIT_BANNER, '')
    .split(SEPARATOR_LINE)
    .map((block) => block.trim())
    .filter((block) => block.length > 0);

  const components: Component[] = [];

  for (const block of blocks) {
    const licenseHeadingMatch = LICENSE_HEADING.exec(block);
    if (!licenseHeadingMatch) continue;

    const dependencySection = block.slice(0, licenseHeadingMatch.index);
    const rest = block.slice(licenseHeadingMatch.index + licenseHeadingMatch[0].length).trim();

    const noticesMatch = NOTICES_HEADING.exec(rest);
    const licenseText = (noticesMatch ? rest.slice(0, noticesMatch.index) : rest).trim();
    const noticesText = noticesMatch
      ? rest.slice(noticesMatch.index + noticesMatch[0].length).trim()
      : '';

    const dependencies = [...dependencySection.matchAll(DEPENDENCY_LINE)].map((match) =>
      splitNameVersion(match[1] ?? ''),
    );
    if (dependencies.length === 0) continue;

    const licenseId = guessLicenseIdFromText(licenseText);
    // shared by every dependency in the block, as they share the text
    const licenses: LicenseInfo[] = [{ id: licenseId, name: licenseId, text: licenseText }];

    for (const dependency of dependencies) {
      components.push({
        name: dependency.name,
        version: dependency.version,
        licenses,
        copyrights: noticesText ? [{ text: noticesText }] : [],
      });
    }
  }

  return { source: 'generate-license-file', components };
}
