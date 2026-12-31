# Moving to license-compass

license-compass brings three packages together: npm-license-tracker, license-compliance-gate and
foss-notices-viewer. This guide covers the move from each of them. Find the section for the package you use; you
can skip the others.

- [From npm-license-tracker](#from-npm-license-tracker)
- [From license-compliance-gate](#from-license-compliance-gate)
- [From foss-notices-viewer](#from-foss-notices-viewer)
- [What happens to the old packages](#what-happens-to-the-old-packages)

All three need the same first step: Node.js 22.12 or newer.

## From npm-license-tracker

For most projects this is a change of name. license-compass is the tracker's successor: the same scanner, the same
options, the same reports, and the same file and folder names, so pipelines that publish
`npm_licenses/npm_licenses.junit.xml` keep working.

### Steps

1. Replace the package:

   ```sh
   npm uninstall npm-license-tracker
   npm install --save-dev license-compass
   ```

2. Replace the command. `npm-tracker` and `npx npm-license-tracker` become `license-compass`; the options stay as
   they are:

   ```diff
   - npx npm-license-tracker --path . --ci --production --format junit --onlyAllow "@permissive"
   + npx license-compass --path . --ci --production --format junit --onlyAllow "@permissive"
   ```

3. Rename the configuration, if you have one. `license-tracker.json` becomes `license-compass.json`, and a
   `"licenseTracker"` key in `package.json` becomes `"licenseCompass"`. The contents don't change. Until you rename
   it, the old name still works, and every run prints a reminder:

   ```text
   Notice: license-tracker.json has npm-license-tracker's name; rename it to license-compass.json
   ```

4. Check how your pipeline reads the exit code (see below).

### What behaves differently

**Exit codes.** The tracker exited with 1 for every failure. license-compass tells the failures apart:

| Code | npm-license-tracker | license-compass |
| ---- | ------------------- | --------------- |
| 1 | A license rule was broken, the scan was incomplete, or anything else went wrong | A license rule was broken |
| 2 | Not used | The scan is incomplete: a dependency is missing or unreadable |
| 3 | Not used | A wrong option, a broken configuration file, or another error |

A pipeline that treats any non-zero code as failure needs no change. A script that tests for exactly 1 to mean
"something is wrong" should test for "not 0" instead.

**Node.js.** npm-license-tracker supported Node.js 20 and newer; license-compass needs 22.12 or newer.

**The policy message** now explains each violation with the chain of dependencies that brought the package in, and
ends with a line on how to add an exception:

```text
Error: License policy violated by 1 package(s):
  some-lib:2.1.0 (GPL-3.0-only): not allowed by the onlyAllow list
    why: demo-shop → report-kit@1.4.0 → some-lib@2.1.0 (production)
To allow a package anyway, add it to "exceptions" in license-compass.json, with a reason.
```

**Package metadata** is cleaned before it is printed or written: terminal escape sequences and control characters
are removed, and CI logging commands such as `##vso[` are broken up. For an ordinary package the reports are
identical to the tracker's, apart from the HTML report's footer, which names license-compass; they differ only where
a package's description or author contained such characters.

**Versions with build metadata.** A package whose version has a `+` part, such as `16.14.0+4.13.0`, made
npm-license-tracker before 4.1.5 report the scan as incomplete. license-compass reads it like any other.

### From code

```diff
- const { run, LicensePolicyError } = require('npm-license-tracker');
+ const { run, LicensePolicyError } = require('license-compass/node');
```

The options of `run()` are the same, and `LicensePolicyError` and `IncompleteScanError` keep their names and
properties. `run()` takes an optional second argument, a logger with `info(line)` and `warn(line)`, for when the
summary shouldn't go to the console. The old `require('npm-license-tracker/src')` path has no equivalent; use
`license-compass/node`.

### What you gain

None of these is needed for the move, but each is worth a look:

- `license-compass init` writes a starting policy from the licenses in use today.
- `exceptions` in the configuration allow a single package to break the rule, with a reason and an optional expiry
  date.
- `license-compass drift` fails only on licenses that are new since a saved baseline, which makes adopting a policy
  in a large project much easier.
- `license-compass notices --production` writes the third-party notices file to ship with your software.
- Several projects in one run: `license-compass apps/web apps/api`.

## From license-compliance-gate

license-compass does what the gate did, with a different scanner underneath: the one from npm-license-tracker,
which handles Yarn Plug'n'Play, pnpm and workspace patterns that the gate's scanner did not.

### Steps

1. Replace the package:

   ```sh
   npm uninstall license-compliance-gate
   npm install --save-dev license-compass
   ```

2. Replace the commands, using the table below.

3. **Keep a policy.** The gate blocked copyleft licenses even without a configuration file. license-compass has no
   built-in policy: without one, it writes the reports and passes. If you relied on the gate's default, say so
   explicitly:

   ```sh
   npx license-compass --path . --failOn "@strong-copyleft"
   ```

   If you have a `compliance.config.json`, license-compass reads and translates it, so the policy carries over (see
   [Your policy file](#your-policy-file)).

4. Move the drift baseline, if you use one (see [Drift](#drift)).

### Commands

| license-compliance-gate | license-compass |
| ----------------------- | --------------- |
| `compliance-gate scan .` | `license-compass --path .` |
| `scan . --out report.html` | `license-compass --path . --format html` |
| `scan . --out report.md` | `--format markdown` |
| `scan . --out report.xml` (JUnit) | `--format junit` |
| `scan . --out report.json` | Always written: `npm_licenses.json` |
| `scan . --out report.xlsx` | `--format csv` opens in Excel; for a workbook, after a run with `--ci`: `license-compass report npm_licenses/npm_licenses.json -f license-compass -o report.xlsx` |
| `scan . --out report.sarif` | Not available yet; planned after 1.0 |
| `--policy <file>` | `--config <file>` |
| `--no-fail` | `--no-config`, for a run without a policy |
| `--violations-only` | No equivalent: the HTML report lists the violations at the top, and JUnit marks them as failed tests |
| `--source lockfile` | Not available: install the dependencies and scan `node_modules` (see below) |
| `compliance-gate drift .` | `license-compass drift` |
| `compliance-gate scan-workspace ./a ./b --out report.html` | `license-compass ./a ./b --format html` |

The gate wrote one report to the file named by `--out`. license-compass writes its reports into a folder,
`npm_licenses/` inside the project by default. In a pipeline, add `--ci` to get the same paths on every run:
`npm_licenses/npm_licenses.html`, `npm_licenses/npm_licenses.junit.xml`, and so on. `--outputDir` puts them
elsewhere.

`scan-workspace` wrote one combined report for all projects. license-compass gives each project its own reports and
uses the most serious result as the exit code. If you need a combined report, please open an issue.

The lockfile mode is gone on purpose. A lockfile names packages but often not their licenses: in one check, 130 of
358 entries had none. Scanning the installed packages is the only way to get every license.

### Your policy file

`compliance.config.json` is read and translated, so you can switch first and rewrite the file later. Each run prints
the translation:

```text
Notice: compliance.config.json is license-compliance-gate's policy, read as {"failOn":["@strong-copyleft"]}; put that in license-compass.json instead
```

Copy the printed rules into a `license-compass.json` and delete the old file. The translation works like this:

| Gate setting | license-compass |
| ------------ | --------------- |
| `disallowedLicenses` | Added to `failOn` as they are |
| `disallowedRiskTiers: ["copyleft"]` | `failOn: ["@strong-copyleft"]` |
| `"weak-copyleft"` | `@weak-copyleft` |
| `"unknown"` | `@unknown`; see the note below |
| `"permissive"` | `@permissive` |
| `"proprietary"` | Nothing: license-compass has no list of proprietary licenses |
| `licenseRiskMap` | An entry mapped to a blocked tier is added to `failOn`. Other entries are dropped; the notice lists those whose removal changes the result |

A note on `"unknown"`. The gate failed every license it didn't recognise. `@unknown` fails packages without a license
(`UNKNOWN`, `UNLICENSED`, `No information found`), but not a license id it hasn't seen before. For that stricter
rule, switch to an allow list: `onlyAllow` fails every license not on it. `license-compass init` writes one for you.

### Drift

license-compass reads the gate's baseline, `.compliance/baseline.json`. Two behaviours differ:

- **When it fails.** The gate's `drift` only reported changes unless you added `--fail-on-change`. license-compass
  fails when a license appears that isn't in the baseline, which is usually the point of the check. `--fail-on-change`
  still fails on any change at all.
- **Where the baseline lives.** The default is `license-compass.baseline.json` in the project.

To move the baseline without losing what it protects, first compare against the old one, then save the new one:

```sh
npx license-compass drift --baseline .compliance/baseline.json   # anything new since the gate's baseline?
npx license-compass drift --update-baseline                      # saves license-compass.baseline.json
```

Commit `license-compass.baseline.json` and delete `.compliance/baseline.json`.

### Exit codes

The gate exited with 1 for a violation and for an error alike. license-compass uses 1 for a broken rule, 2 for an
incomplete scan and 3 for any other error. A pipeline that fails on any non-zero code needs no change.

### From code

| license-compliance-gate | license-compass |
| ----------------------- | --------------- |
| `scanWithSource(dir, 'node_modules')` | `scanProject(dir)` from `license-compass/node` |
| `evaluatePolicy(document, policy)` | `checkLicensePolicy(packages, { failOn: expandPresets(list, 'failOn') })` from `license-compass`; expand `@` presets first, or they match nothing |
| `loadPolicyConfig()` | `run({ path, config: true })` reads and translates the configuration |
| `writeReport(document, file, violations, chains)` | `run()` writes every report; violations carry their chain in `why` |

## From foss-notices-viewer

The viewer moved in whole: the same components, the same readers and validators, the same command-line commands.
What changes is mostly where you import from.

### Steps

1. Replace the package:

   ```sh
   npm uninstall foss-notices-viewer
   npm install license-compass
   ```

2. Change the imports:

   | foss-notices-viewer | license-compass |
   | ------------------- | --------------- |
   | `foss-notices-viewer` | `license-compass` |
   | `foss-notices-viewer/react` | `license-compass/react` |
   | `foss-notices-viewer/validation` | `license-compass/validation` |
   | `foss-notices-viewer/export` | `license-compass/report` |
   | `foss-notices-viewer/styles.css` | `license-compass/styles.css` |

3. If you call `validateByFormat`, import it from `license-compass/validation` (see below).

4. Replace the command: `foss-notices-viewer` and `fnv` become `license-compass`. The subcommands and their options
   are the same:

   ```diff
   - fnv validate sbom.spdx.json -f spdx
   + license-compass validate sbom.spdx.json -f spdx
   ```

### What behaves differently

**`validateByFormat`** moved from the main entry to `license-compass/validation`, and it is now synchronous. It used
to return a promise; it now returns the report directly. Code that awaits it keeps working, since awaiting a plain
value is harmless; code that calls `.then()` on the result has to change. The import changes in either case:

```diff
- import { validateByFormat } from 'foss-notices-viewer';
- const report = await validateByFormat('spdx', text);
+ import { validateByFormat } from 'license-compass/validation';
+ const report = validateByFormat('spdx', text);
```

The move keeps the main entry small: the JSON Schemas weigh about 500 KB, and a page that never validates no longer
loads them.

**A new format,** `license-compass`, reads the `npm_licenses.json` a scan writes. If your TypeScript code switches
over `NoticesSource` or `NoticesFileFormat` exhaustively, add a case for it.

**Exit codes.** A failed `validate` and `diff --fail-on-change` still exit with 1. Every other error, such as a
missing file or an unknown format, now exits with 3 instead of 1. On the command line, a word that is not a command
is read as a folder to scan. A mistyped command name therefore ends in an error about an option the scan doesn't
know, such as `unknown option '-f'`, or about a folder without a `package.json`. If you see one, check the spelling
of the command first.

**Links.** The viewer links a package's homepage and license URL only when it starts with `http://` or `https://`.
Anything else is shown as text, because React 18 still follows a `javascript:` link from an untrusted file.

**Input limits.** Files over 64 MB, or nested deeper than 100 levels, are refused with a clear message. Keys such as
`__proto__` are dropped while a file is read.

**Excel files** are written by a small built-in writer instead of exceljs, which removed exceljs's dependencies and
their security advisories from your install. The sheets have the same columns and the same contents, with a bold
header row and set column widths; the cell formatting is plainer than before.

The components' props, the hooks, the `NoticesDocument` model and the `fnv-` CSS class names are unchanged.

## What happens to the old packages

| Package | From license-compass 1.0 |
| ------- | ------------------------ |
| npm-license-tracker | Security and critical fixes only, for at least six months. Then it is deprecated on npm. |
| license-compliance-gate | Deprecated on npm. |
| foss-notices-viewer | Deprecated on npm. |

A deprecated package still installs and still works; npm shows a warning that points here. Nothing breaks on the
day of the deprecation. Apart from npm-license-tracker's security fixes, the old packages get no further changes.

If something in your setup has no equivalent in this guide, please
[open an issue](https://github.com/amittkSharma/license-compass/issues): a gap in the migration is a bug.
