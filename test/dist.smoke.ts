// Smoke test for the BUILT package (`npm run test:dist` builds first). Unlike the other tests it goes
// through package.json, as a consumer would: the exports map, the bin target and the compiled CLI.
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { test } from 'vitest';
import { makeFixture, runDir } from './helpers';

const exec = promisify(execFile);
const pkg = JSON.parse(readFileSync('package.json', 'utf8'));
const bin: string = pkg.bin['license-compass'];
const cli = (...args: string[]) => exec(process.execPath, [bin, ...args]);

test('the bin target exists and starts with a shebang', () => {
  assert.ok(existsSync(bin), `${bin} is missing: run "npm run build"`);
  assert.match(readFileSync(bin, 'utf8'), /^#!\/usr\/bin\/env node/);
});

test('both entry points load with import and with require', async () => {
  // self-reference through the package's own exports map, like a dependent project would
  const require = createRequire(import.meta.url);
  for (const load of [(id: string) => import(id), (id: string) => require(id)]) {
    const core = await load(pkg.name);
    const node = await load(`${pkg.name}/node`);
    assert.equal(typeof core.checkLicensePolicy, 'function');
    assert.equal(core.run, undefined, 'run() reads files, so it is not in the browser-safe entry');
    assert.equal(typeof node.run, 'function');
    assert.equal(typeof node.checkLicensePolicy, 'function');
    for (const name of ['drift', 'writeNotices', 'initConfig', 'checkExceptions']) {
      assert.equal(typeof node[name], 'function', name);
    }
  }
});

test('the viewer entries load with import and with require', async () => {
  const require = createRequire(import.meta.url);
  for (const load of [(id: string) => import(id), (id: string) => require(id)]) {
    const core = await load(pkg.name);
    assert.equal(typeof core.parseByFormat, 'function');
    assert.equal(typeof (await load(`${pkg.name}/validation`)).validateByFormat, 'function');
    assert.equal(typeof (await load(`${pkg.name}/report`)).exportNoticesToExcel, 'function');
    assert.equal(typeof (await load(`${pkg.name}/react`)).NoticesViewer, 'function');
  }
  assert.ok(existsSync(join('dist', 'styles.css')), 'styles.css is missing');
});

test('the browser entries import nothing from Node', () => {
  const entries = ['index', 'validation', 'report', 'react'];
  for (const file of entries.flatMap((name) => [`dist/${name}.js`, `dist/${name}.cjs`])) {
    assert.doesNotMatch(
      readFileSync(file, 'utf8'),
      /["']node:|require\(["'](fs|path|os)["']\)/,
      file,
    );
  }
});

test('the compiled CLI prints its version and writes every report', async () => {
  assert.equal((await cli('--version')).stdout.trim(), pkg.version);
  const root = makeFixture();
  const { stdout } = await cli('--path', root, '--format', 'all');
  assert.match(stdout, /^Wrote: json, csv, html, junit, markdown$/m);
  for (const file of ['json', 'csv', 'html', 'junit.xml', 'md']) {
    assert.ok(existsSync(join(runDir(root), `npm_licenses.${file}`)), file);
  }
});

test('the compiled CLI exits 3 when the project cannot be read', async () => {
  await assert.rejects(
    cli('--path', join(makeFixture(), 'missing')),
    (err: { code: number; stderr: string }) => {
      assert.equal(err.code, 3);
      assert.match(err.stderr, /^Error: Not able to read the package file/m);
      return true;
    },
  );
});

test('the compiled CLI validates a file, loading the validator from its own entry', async () => {
  const { stdout } = await cli(
    'validate',
    'test/fixtures/notices/cyclonedx-1.6-sample.json',
    '-f',
    'cyclonedx',
  );
  assert.match(stdout, /CycloneDX 1\.6 JSON Schema/);
  assert.match(stdout, /valid/);
});

test('the published tarball holds the build and the docs, nothing else', async () => {
  const { stdout } = await exec('npm', ['pack', '--dry-run', '--json', '--ignore-scripts']);
  const files: string[] = JSON.parse(stdout)[0].files.map((f: { path: string }) => f.path);
  const allowed =
    /^(dist\/[\w.-]+\.(js|cjs|d\.ts|d\.cts|css)|package\.json|README\.md|LICENSE|CHANGELOG\.md|MIGRATION\.md|SECURITY\.md)$/;
  assert.deepEqual(
    files.filter((file) => !allowed.test(file)),
    [],
  );
  // the JSON Schemas are about 500 KB: only the validation entry may carry them
  const withSchemas = files.filter(
    (file) =>
      file.startsWith('dist/') && readFileSync(file, 'utf8').includes('bom-1.6.schema.json'),
  );
  assert.deepEqual(withSchemas.sort(), ['dist/validation.cjs', 'dist/validation.js']);
});
