import { checkInput } from '../core/notices/input';
import {
  FORMAT_META,
  type FormatAdapterOptions,
  type NoticesFileFormat,
} from '../core/notices/pipeline';
import { validateBlackDuckNotices } from './blackDuck';
import { validateCycloneDxBom } from './cyclonedx';
import { validateGenerateLicenseFileText } from './generateLicenseFile';
import { validateLicenseCompassReport } from './licenseCompass';
import { validateSpdxDocument } from './spdx';
import type { ValidationReport } from './types';

/** Checks a notices file against its format: the official JSON Schema, or this package's own rules. */
export function validateByFormat(
  format: NoticesFileFormat,
  text: string,
  options: FormatAdapterOptions = {},
): ValidationReport {
  // the schema check recurses, so the nesting limit protects the stack
  checkInput(text, FORMAT_META[format].kind);
  switch (format) {
    case 'spdx':
      return validateSpdxDocument(text);
    case 'cyclonedx':
      return validateCycloneDxBom(text);
    case 'generate-license-file':
      return validateGenerateLicenseFileText(text);
    case 'black-duck':
      return validateBlackDuckNotices(text, { sectionDelimiter: options.sectionDelimiter });
    case 'license-compass':
      return validateLicenseCompassReport(text);
  }
}
