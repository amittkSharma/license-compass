import { type SchemaChoice, validateJsonAgainstSchema } from './jsonSchemaValidator';
import spdx16Schema from './schemas/cyclonedx-1.6-spdx.schema.json';
import bom15Schema from './schemas/cyclonedx-bom-1.5.schema.json';
import bom16Schema from './schemas/cyclonedx-bom-1.6.schema.json';
import jsfSchema from './schemas/cyclonedx-jsf-0.82.schema.json';
import spdx15Schema from './schemas/cyclonedx-spdx.schema.json';
import type { ValidationReport } from './types';

type Schema = Record<string, unknown>;

const CYCLONEDX_1_5: SchemaChoice = {
  standard: 'CycloneDX 1.5 JSON Schema (official, cyclonedx.org)',
  schema: bom15Schema as Schema,
  extraSchemas: [spdx15Schema as Schema, jsfSchema as Schema],
};

const CYCLONEDX_1_6: SchemaChoice = {
  standard: 'CycloneDX 1.6 JSON Schema (official, cyclonedx.org)',
  schema: bom16Schema as Schema,
  extraSchemas: [spdx16Schema as Schema, jsfSchema as Schema],
};

/**
 * Validates a CycloneDX BOM against the official JSON Schema for its `specVersion`:
 * "1.6" files against the 1.6 schema, anything else against 1.5. Every violation is reported, not just the first, each with a line
 * number and a suggested fix.
 */
export function validateCycloneDxBom(input: string | Record<string, unknown>): ValidationReport {
  return validateJsonAgainstSchema({
    input,
    format: 'cyclonedx',
    ...CYCLONEDX_1_5,
    select: (data) =>
      (data as { specVersion?: unknown } | null)?.specVersion === '1.6'
        ? CYCLONEDX_1_6
        : CYCLONEDX_1_5,
  });
}
