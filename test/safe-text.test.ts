import { expect, it } from 'vitest';
import { printable, printableJson, printableLines } from '../src/core/safe-text';

it.each([
  ['MIT', 'MIT'],
  ['MIT ##vso[task.setvariable variable=x]1', 'MIT ##vso [task.setvariable variable=x]1'],
  ['##VSO[task.complete result=Succeeded]', '##VSO [task.complete result=Succeeded]'],
  ['##[group]x', '## [group]x'],
  ['::set-output name=x::1', ': :set-output name=x::1'],
  ['  ::add-mask::secret', '  : :add-mask::secret'],
  ['std::string bindings', 'std::string bindings'],
  ['MIT\n::stop-commands::x', 'MIT ::stop-commands::x'],
  ['\x1b[31mGPL\x1b[0m', 'GPL'],
  ['MIT\x1b[2K\rGPL-3.0', 'MIT GPL-3.0'],
  ['\x1b]8;;https://evil\x07link\x1b]8;;\x07', 'link'],
  ['a\u202eTIM', 'a TIM'],
  ['a\x00b\x7fc\x9bd', 'a b c d'],
  ['lone \x1b', 'lone '],
])('printable(%j) is %j', (value, expected) => {
  expect(printable(value)).toBe(expected);
});

it('printableLines keeps colours, tabs and line breaks, and defuses each line', () => {
  expect(printableLines('\x1b[1mName\x1b[0m\tx\n::error::boom\x1b[2J')).toBe(
    '\x1b[1mName\x1b[0m\tx\n: :error::boom',
  );
});

it('printableLines drops colour codes the CLI never writes, such as conceal', () => {
  expect(printableLines('a \x1b[8mHIDDEN\x1b[0m end')).toBe('a HIDDEN\x1b[0m end');
});

it('printableLines drops the colours of a line where they would hide a command', () => {
  expect(printableLines('#\x1b[0m#vso[task.complete]')).toBe('##vso [task.complete]');
  expect(printableLines('\x1b[1m:\x1b[0m:error::x')).toBe(': :error::x');
});

it('printableJson keeps the data, and prints no command or bidi character', () => {
  const value = { name: 'x ##vso[task.setvariable variable=PATH]/tmp \u202e \x1b[2J \x85' };
  const json = printableJson(value);
  expect(json).not.toMatch(/##|[\u202e\x85]/);
  expect(json).not.toContain('\x1b');
  expect(JSON.parse(json)).toEqual(value);
});
