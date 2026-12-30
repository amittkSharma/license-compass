import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { cpSync, existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { test } from 'vitest';
import { LicensePolicyError, ProjectsFailedError, runProjects } from '../src/node';
import { makeFixture, makeTree, recordingLog, writeJson } from './helpers';

const exec = promisify(execFile);
const cli = (...args: string[]) =>
  exec(process.execPath, ['--import', 'tsx', 'src/cli/bin.ts', ...args]);

/** Two fixture projects, `web` and `api`, under one folder; `api` fails on its own config. */
const twoProjects = () => {
  const parent = makeTree({});
  const web = join(parent, 'web');
  const api = join(parent, 'api');
  cpSync(makeFixture(), web, { recursive: true });
  cpSync(makeFixture(), api, { recursive: true });
  writeJson(join(api, 'license-compass.json'), { failOn: ['Apache-2.0'] });
  return { web, api };
};

test('several projects: each is gated by its own config, and one failing does not stop the others', async () => {
  const { web, api } = twoProjects();
  const outputDir = makeTree({});
  const { info, warn, log } = recordingLog();
  await assert.rejects(runProjects([api, web], { config: true, outputDir }, log), (err) => {
    assert.ok(err instanceof ProjectsFailedError);
    assert.deepEqual(
      err.failures.map((f) => f.path),
      [api],
    );
    assert.ok(err.failures[0].error instanceof LicensePolicyError);
    assert.equal(err.message, `1 of 2 projects failed: ${api}`);
    return true;
  });
  // both were scanned, each into its own folder
  assert.deepEqual(readdirSync(outputDir).sort(), ['api', 'web']);
  assert.match(info.join('\n'), /^Project 1 of 2: .*api$/m);
  assert.match(info.join('\n'), /^Project 2 of 2: .*web$/m);
  assert.match(warn.join('\n'), /^Error: License policy violated by 1 package/m);
});

test('several projects: a config file given explicitly applies to every one of them', async () => {
  const { web, api } = twoProjects();
  const strict = writeJson(join(makeTree({}), 'strict.json'), { onlyAllow: ['MIT'] });
  const { log } = recordingLog();
  await assert.rejects(
    runProjects([web, api], { config: strict, outputDir: makeTree({}) }, log),
    (err) => {
      assert.ok(err instanceof ProjectsFailedError);
      assert.equal(err.failures.length, 2);
      return true;
    },
  );
});

test('several projects: two folders with one name cannot share the output folder', async () => {
  const a = join(makeTree({}), 'app');
  const b = join(makeTree({}), 'app');
  await assert.rejects(
    runProjects([a, b], { outputDir: makeTree({}) }),
    /Two projects are in folders named "app".*run them separately/,
  );
  assert.ok(!existsSync(a) && !existsSync(b), 'nothing was scanned');
});

test('CLI: folders can be given without --path; the exit code is the most serious result', async () => {
  const { web, api } = twoProjects();
  const outputDir = makeTree({});
  // --path comes after the folders; --no-config drops api's failOn, so both pass
  const passing = await cli(web, '--path', api, '--outputDir', makeTree({}), '--no-config');
  assert.match(passing.stdout, /^Project 1 of 2: .*web$/m);
  assert.match(passing.stdout, /^Project 2 of 2: .*api$/m);

  // a policy violation (1) and an incomplete scan (2): exit 2
  const fresh = makeTree({
    'package.json': { name: 'fresh', version: '1.0.0', dependencies: { lodash: '4.17.21' } },
  });
  await assert.rejects(
    cli(api, fresh, '--outputDir', outputDir),
    (err: { code: number; stderr: string }) => {
      assert.equal(err.code, 2);
      assert.match(err.stderr, /^Error: 2 of 2 projects failed: /m);
      return true;
    },
  );
  // ... and a project that can't be read at all (3): exit 3
  await assert.rejects(
    cli(api, fresh, join(fresh, 'missing'), '--outputDir', makeTree({})),
    (err: { code: number }) => err.code === 3,
  );
});

test('CLI: no folder and no --path is a usage error', async () => {
  await assert.rejects(cli(), (err: { code: number; stderr: string }) => {
    assert.equal(err.code, 3);
    assert.match(err.stderr, /--path is required .*or give the folders to scan/);
    return true;
  });
});
