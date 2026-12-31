import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { applyExceptions, checkExceptions } from '../src/core/exceptions';
import type { PolicyViolation } from '../src/core/policy';
import { LicensePolicyError, run } from '../src/node';
import { loadConfig } from '../src/node/config';
import { makeFixture, makeTree, recordingLog, writeJson } from './helpers';

const violation = (key: string): PolicyViolation => ({
  package: key,
  licenses: 'GPL-3.0',
  rule: 'failOn',
});

describe('checkExceptions', () => {
  it('accepts package, reason and an optional expiry day, trimmed', () => {
    expect(
      checkExceptions([
        { package: ' some-lib@2 ', reason: ' build tool only ' },
        { package: '@sc/bar', reason: 'r', expires: '2027-06-30' },
      ]),
    ).toEqual([
      { package: 'some-lib@2', reason: 'build tool only' },
      { package: '@sc/bar', reason: 'r', expires: '2027-06-30' },
    ]);
  });

  it.each([
    [{}, /"exceptions" must be a list/],
    [['x'], /exceptions\[0\] must be an object/],
    [[{ package: 'x', reason: 'r', until: '2027-01-01' }], /unknown key "until"/],
    [[{ reason: 'r' }], /"package" must name a package/],
    [[{ package: 'x' }], /exceptions\[0\] \(x\): "reason" is required/],
    [[{ package: 'x', reason: '  ' }], /"reason" is required/],
    [[{ package: 'x', reason: 'r', expires: '30.06.2027' }], /"expires" must be a date/],
    [[{ package: 'x', reason: 'r', expires: '2027-02-30' }], /"expires" must be a date/],
  ])('refuses %j', (value, message) => {
    expect(() => checkExceptions(value)).toThrow(message);
  });
});

describe('applyExceptions', () => {
  const today = '2027-01-15';

  it('matches by name, major, or exact version; a major does not cover a longer one', () => {
    const { violations, excepted } = applyExceptions(
      [violation('a:2.1.0'), violation('b:20.0.0'), violation('c:1.0.0'), violation('@sc-d:1.2.3')],
      [
        { package: 'a@2', reason: 'r' },
        { package: 'b@2', reason: 'r' },
        { package: 'c', reason: 'r' },
        { package: '@sc/d@1.2.3', reason: 'r' },
      ],
      today,
    );
    expect(excepted.map((e) => e.violation.package)).toEqual(['a:2.1.0', 'c:1.0.0', '@sc-d:1.2.3']);
    expect(violations.map((v) => v.package)).toEqual(['b:20.0.0']);
  });

  it('keeps an exception on its expiry day, and drops it the day after, naming it', () => {
    const exception = { package: 'a', reason: 'until the rewrite', expires: today };
    expect(applyExceptions([violation('a:1.0.0')], [exception], today).violations).toEqual([]);
    expect(applyExceptions([violation('a:1.0.0')], [exception], '2027-01-16').violations).toEqual([
      { ...violation('a:1.0.0'), expired: exception },
    ]);
  });

  it('reports the exceptions that allow nothing', () => {
    const stale = { package: 'gone', reason: 'r' };
    expect(applyExceptions([violation('a:1.0.0')], [stale], today).unused).toEqual([stale]);
  });
});

describe('exceptions in a run', () => {
  afterEach(() => vi.useRealTimers());

  // makeFixture: only baz@3.0.0 is Apache-2.0, so failOn Apache-2.0 breaks the policy with one package
  const scan = (exceptions: object[]) => {
    const { info, warn, log } = recordingLog();
    const root = makeFixture();
    writeJson(join(root, 'license-compass.json'), { failOn: ['Apache-2.0'], exceptions });
    const done = run({ path: root, config: true, outputDir: makeTree({}) }, log);
    return { done, info, warn };
  };

  it('passes when an exception allows the package, and says so in the summary', async () => {
    const { done, info } = scan([{ package: 'baz@3', reason: 'vendored, rewrite planned' }]);
    await done;
    expect(info).toContain('Policy: passed (rules from license-compass.json)');
    expect(info).toContain('Exceptions: 1 package allowed: baz:3.0.0 (vendored, rewrite planned)');
  });

  it('fails with exit-1 error when the exception has expired', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2027, 6, 1)); // 1 July 2027, local time
    const { done } = scan([{ package: 'baz', reason: 'vendored', expires: '2027-06-30' }]);
    const error = await done.catch((e: unknown) => e);
    expect(error).toBeInstanceOf(LicensePolicyError);
    expect((error as Error).message).toContain(
      [
        '  baz:3.0.0 (Apache-2.0): license is on the failOn list',
        '    why: fx → baz@3.0.0 (development)',
        '    exception expired on 2027-06-30: vendored',
      ].join('\n'),
    );
  });

  it('warns about an exception that allows nothing', async () => {
    const { done, warn } = scan([
      { package: 'baz', reason: 'r' },
      { package: 'left-pad', reason: 'r' },
    ]);
    await done;
    expect(warn).toEqual([
      'Warning: the exception for "left-pad" allows no package that breaks the policy; remove it',
    ]);
  });

  it('names the config file when an exception is wrong', () => {
    const root = makeFixture();
    writeJson(join(root, 'license-compass.json'), { exceptions: [{ package: 'foo' }] });
    expect(() => loadConfig(root, true)).toThrow(
      'license-compass.json: exceptions[0] (foo): "reason" is required: say why the package is allowed',
    );
  });
});
