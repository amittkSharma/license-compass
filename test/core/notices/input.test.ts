import { describe, expect, it } from 'vitest';
import { MAX_INPUT_LENGTH, MAX_JSON_DEPTH, parseJsonInput } from '../../../src/core/notices/input';
import { checkFormatMatch, parseByFormat } from '../../../src/core/notices/pipeline';
import { validateByFormat } from '../../../src/validation/byFormat';

const nested = (depth: number) => `${'['.repeat(depth)}${']'.repeat(depth)}`;

describe('notices input limits', () => {
  it('drops __proto__, constructor and prototype keys, at any depth', () => {
    const data = parseJsonInput(
      '{"a": {"__proto__": {"polluted": true}, "constructor": {"prototype": {"x": 1}}, "b": 1}}',
    ) as { a: Record<string, unknown> };
    expect(data).toEqual({ a: { b: 1 } });
    expect(Object.hasOwn(data.a, '__proto__')).toBe(false);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });

  it('reads an SPDX file whose package carries __proto__, without it', () => {
    const doc = parseByFormat(
      'spdx',
      '{"spdxVersion": "SPDX-2.3", "name": "app", "packages": [{"name": "left-pad", "versionInfo": "1.3.0", "__proto__": {"isAdmin": true}}]}',
    );
    expect(doc.components.map((c) => c.name)).toEqual(['left-pad']);
    expect((doc.components[0] as unknown as Record<string, unknown>).isAdmin).toBeUndefined();
  });

  it('counts nesting outside strings only', () => {
    expect(() => parseJsonInput(nested(MAX_JSON_DEPTH))).not.toThrow();
    expect(() => parseJsonInput(`["${'['.repeat(1000)}"]`)).not.toThrow();
    expect(() => parseJsonInput(`["\\"", ${nested(MAX_JSON_DEPTH)}]`)).toThrow(/deeper than 100/);
  });

  it('refuses a file nested too deeply wherever it comes in: format check, parse, validation', () => {
    const deep = `{"a": ${nested(MAX_JSON_DEPTH + 1)}}`;
    expect(checkFormatMatch('cyclonedx', deep)).toMatch(/nests deeper than 100 levels/);
    expect(() => parseByFormat('cyclonedx', deep)).toThrow(/nests deeper/);
    expect(() => validateByFormat('cyclonedx', deep)).toThrow(/nests deeper/);
  });

  it('refuses a file over the size limit, text formats too', () => {
    const huge = 'x'.repeat(MAX_INPUT_LENGTH + 1);
    expect(() => parseByFormat('generate-license-file', huge)).toThrow(/too large to read: 65 MB/);
    expect(checkFormatMatch('black-duck', huge)).toMatch(/too large/);
  });
});
