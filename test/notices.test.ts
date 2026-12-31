import { execFile } from 'node:child_process';
import { mkdirSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { describe, expect, it } from 'vitest';
import { writeNotices } from '../src/node';
import { renderNotices } from '../src/report/notices';
import { makeFixture, makeTree, recordingLog } from './helpers';

const exec = promisify(execFile);

describe('renderNotices', () => {
  const entries = [
    {
      name: 'a_b',
      version: '1.0.0',
      licenses: 'MIT',
      url: 'https://x.io/a',
      licenseText: 'MIT text\n',
    },
    { name: 'c', version: '2.0.0', licenses: 'Apache-2.0', noticeText: 'Made by C' },
  ];

  it('writes text: a rule, name and version, license, source, the texts', () => {
    expect(renderNotices('app', entries, 'text')).toBe(
      [
        'Third-party notices for app',
        '',
        'app uses the 2 open source package(s) below. Their licenses and notices follow.',
        '',
        '='.repeat(80),
        'a_b 1.0.0',
        'License: MIT',
        'Source: https://x.io/a',
        '',
        'MIT text',
        '',
        '='.repeat(80),
        'c 2.0.0',
        'License: Apache-2.0',
        '',
        'No license file was found in this package.',
        '',
        '--- NOTICE ---',
        '',
        'Made by C',
        '',
      ].join('\n'),
    );
  });

  it('writes Markdown with escaped names and fences the text cannot close', () => {
    const md = renderNotices(
      'app',
      [{ name: 'a_b', version: '1.0.0', licenses: 'MIT', licenseText: 'see ```code```' }],
      'markdown',
    );
    expect(md).toContain('## a\\_b 1.0.0');
    expect(md).toContain('````\nsee ```code```\n````');
  });
});

describe('writeNotices', () => {
  const notices = async (root: string, out?: string) => {
    const { info, warn, log } = recordingLog();
    const result = await writeNotices({ path: root, production: true, out }, log);
    return { result, text: readFileSync(result.file, 'utf8'), info, warn };
  };

  it('writes every production package with its license text and NOTICE, sorted', async () => {
    const root = makeFixture({ dependencies: { foo: '^1.0.0', '@sc/bar': '2.0.0', baz: '3.0.0' } });
    writeFileSync(join(root, 'node_modules', 'baz', 'NOTICE'), 'Baz\nCopyright 2020 Baz Inc.');
    const { result, text, warn } = await notices(root);

    expect(result.file).toBe(join(root, 'THIRD_PARTY_NOTICES.txt'));
    expect([...text.matchAll(/^(\S+ \d+\.\d+\.\d+)$/gm)].map((m) => m[1])).toEqual([
      '@sc-bar 2.0.0',
      'baz 3.0.0',
      'foo 1.0.0', // not foo 2.0.0: it is nested in baz, but baz doesn't depend on it
    ]);
    expect(text).toContain(
      'baz 3.0.0\nLicense: Apache-2.0\n\nApache baz\n\n--- NOTICE ---\n\nBaz\nCopyright 2020 Baz Inc.',
    );
    expect(text).toContain(
      'foo 1.0.0\nLicense: MIT\nSource: https://github.com/acme/foo\n\nMIT foo\n',
    );
    expect(warn).toEqual([
      'Warning: 1 package(s) have no license file to quote, only the license name: @sc-bar:2.0.0',
    ]);
  });

  it('writes Markdown to a .md file', async () => {
    const { text } = await notices(makeFixture(), join(makeTree({}), 'docs', 'NOTICES.md'));
    expect(text).toMatch(/^# Third-party notices for fx\n/);
    expect(text).toContain('## foo 1.0.0');
  });

  it('never quotes a NOTICE that links outside the project', async () => {
    const root = makeFixture({ dependencies: { baz: '3.0.0' } });
    const secret = join(makeTree({}), 'secret');
    writeFileSync(secret, 'PRIVATE KEY');
    symlinkSync(secret, join(root, 'node_modules', 'baz', 'NOTICE'));
    const { text } = await notices(root);
    expect(text).toContain('baz 3.0.0');
    expect(text).not.toContain('PRIVATE KEY');
  });

  it("never quotes a NOTICE that links to the project's own .env", async () => {
    const root = makeFixture({ dependencies: { baz: '3.0.0' } });
    writeFileSync(join(root, '.env'), 'SECRET=hunter2');
    symlinkSync('../../.env', join(root, 'node_modules', 'baz', 'NOTICE'));
    const { text } = await notices(root);
    expect(text).not.toContain('hunter2');
  });

  it('skips a folder named like a NOTICE file', async () => {
    const root = makeFixture({ dependencies: { baz: '3.0.0' } });
    mkdirSync(join(root, 'node_modules', 'baz', 'NOTICE'));
    const { text } = await notices(root);
    expect(text).toContain('baz 3.0.0\nLicense: Apache-2.0\n\nApache baz');
    expect(text).not.toContain('--- NOTICE ---');
  });

  it('runs from the CLI', async () => {
    const root = makeFixture();
    const { stdout } = await exec(process.execPath, [
      '--import',
      'tsx',
      'src/cli/bin.ts',
      'notices',
      root,
      '--production',
    ]);
    expect(stdout).toContain(`Wrote ${join(root, 'THIRD_PARTY_NOTICES.txt')}: 2 packages`); // foo and @sc/bar: baz is a devDependency
  });
});
