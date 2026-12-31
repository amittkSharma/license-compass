import type { LicenseReport } from '../core/model';
import { packageManagerVersion } from '../core/package-manager';
import { ruleText, violationNotes } from '../core/policy';
import {
  oneLine,
  REPORT_FIELDS,
  type ReportMeta,
  reportRows,
  reportTitle,
} from '../core/report-model';

// XML 1.0 forbids most control characters and lone surrogates, and package metadata is untrusted.
const INVALID_XML = /[^\t\n\r\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu;

const XML_ENTITIES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&apos;',
  '\r': '&#13;',
  '\n': '&#10;',
  '\t': '&#9;',
};

const escapeXml = (value: unknown): string =>
  String(value ?? '')
    .replace(INVALID_XML, '')
    .replace(/[&<>"'\r\n\t]/g, (ch) => XML_ENTITIES[ch] as string);

/** For text nodes: keeps line breaks and quotes as they are. */
const escapeText = (value: unknown): string =>
  String(value ?? '')
    .replace(INVALID_XML, '')
    .replace(/[&<>]/g, (ch) => XML_ENTITIES[ch] as string);

const properties = (report: LicenseReport): string => {
  const pm = report.license.packageManager;
  if (!pm) return '';
  const props: [string, string | undefined][] = [
    ['packageManager', pm.name],
    ['packageManagerVersion', packageManagerVersion(pm) || undefined],
    ['lockfile', pm.lockfile],
    ['layout', pm.layout],
  ];
  const lines = props
    .filter((p): p is [string, string] => !!p[1])
    .map(([name, value]) => `      <property name="${name}" value="${escapeXml(value)}"/>`);
  return `    <properties>\n${lines.join('\n')}\n    </properties>\n`;
};

/**
 * JUnit XML (junit-10.xsd, as Azure DevOps "Publish Test Results" reads it): one test case per package,
 * grouped by license in `classname`, with every report field in `system-out`. A package that breaks the
 * policy is a failed test.
 */
export function renderJUnitReport(report: LicenseReport, meta: ReportMeta): string {
  const rows = reportRows(report, meta);
  const failures = rows.filter((r) => r.violation).length;

  const cases = rows
    .map(({ key, entry, violation: v }) => {
      const failure = v
        ? `\n      <failure message="${escapeXml(`${ruleText[v.rule]}: ${v.licenses}`)}" type="LicensePolicyViolation">${escapeText(
            `${key} (${v.licenses}): ${ruleText[v.rule]}${violationNotes(v)
              .map((n) => `\n${n}`)
              .join('')}`,
          )}</failure>`
        : '';
      const out = REPORT_FIELDS.map((f) => `${f}: ${oneLine(entry[f])}`).join('\n');
      return `    <testcase classname="${escapeXml(entry.licenses)}" name="${escapeXml(`${entry['package name']}@${entry['package version']}`)}" time="0">${failure}
      <system-out>${escapeText(out)}</system-out>
    </testcase>`;
    })
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<testsuites name="${escapeXml(reportTitle(meta))}" tests="${rows.length}" failures="${failures}" errors="0" time="0">
  <testsuite name="${escapeXml(reportTitle(meta))}" tests="${rows.length}" failures="${failures}" errors="0" skipped="0" time="0" timestamp="${escapeXml(meta.generatedAt.toISOString())}">
${properties(report)}${cases}
  </testsuite>
</testsuites>
`;
}
