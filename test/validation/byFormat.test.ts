import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { validateByFormat } from '../../src/validation/byFormat';

const fixture = (name: string): string =>
  readFileSync(path.resolve(process.cwd(), 'test/fixtures/notices', name), 'utf-8');

describe('validateByFormat', () => {
  it('dispatches to the matching validator for every format', () => {
    expect(validateByFormat('spdx', fixture('spdx-sample.json'))).toMatchObject({
      valid: true,
      format: 'spdx',
    });
    expect(validateByFormat('cyclonedx', fixture('cyclonedx-sample.json'))).toMatchObject({
      valid: true,
      format: 'cyclonedx',
    });
  });

  it('passes a custom sectionDelimiter through to the Black Duck validator', () => {
    const text = '###\nleft-pad 1.3.0\nLicense: MIT\n###\nCopyright Jane Doe\n###';
    expect(validateByFormat('black-duck', text, { sectionDelimiter: /^###\s*$/m })).toMatchObject({
      valid: true,
    });
  });
});
