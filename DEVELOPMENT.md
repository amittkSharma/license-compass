# Development

This file is for people working on license-compass itself. To use it, read the [README](README.md).

## Getting started

You need Node.js 22.12 or newer and npm.

```sh
npm ci
npm run lint           # Biome: formatting and lint rules
npm run typecheck
npm test               # unit, golden and React (jsdom) tests
npm run check:package  # build, then check the package's shape with publint
npm run test:dist      # build, then load dist/ the way a dependent project would
```

CI runs the same five commands on Node.js 22 and 24. A pull request is ready when all of them pass on both.

## How the code is laid out

The code is in layers, and each layer imports only from the layers below it:

| Folder | Holds | May import |
| ------ | ----- | ---------- |
| `src/cli` | Command-line parsing, exit codes, printing | everything below |
| `src/node` | Everything that touches the file system: scanning, configuration, writing the output | `report`, `core` |
| `src/react` | `NoticesViewer` and its parts | `validation`, `report`, `core` |
| `src/report` | The CSV, HTML, JUnit, Markdown and notices renderers (text in, text out), the Excel and JSON exports | `core` |
| `src/validation` | Checks an SBOM or notices file against its format, with line numbers | `core` |
| `src/core` | The report model, the policy, exceptions, drift, safe text; `core/notices` reads SBOM files | nothing, not even `node:*` |

The package entries follow the layers. `license-compass` exports `core` only, so it runs in a browser, and so do
`license-compass/validation`, `/report`, `/react` and `/styles.css`. `license-compass/node` adds what needs a file
system. The React hook loads `license-compass/validation` with `import()`, which keeps its JSON Schemas out of a
page until a file is actually validated.

Two rules hold throughout:

- **The library never writes to the console.** `run()` and the other Node functions take a `Log` with `info` and
  `warn`. The CLI passes one that makes every line safe to print.
- **Anything read from a package or an SBOM is untrusted.** It is cleaned with `printable()` before it reaches a
  terminal, and files are read only from inside the package they belong to. The [security section](#security) lists
  where each threat is handled.

## Golden tests

`test/golden/golden.test.ts` runs 10 representative command lines on projects built offline (npm, an npm
workspace monorepo, pnpm, Yarn Plug'n'Play) and compares the exit code, the console output and every report file
with the recordings in `test/golden/snapshots/`. Temporary folders and dates are replaced by `{ROOT}`, `{OUT}`,
`{RUN-TIME}`, `{DATE}` and `{TIMESTAMP}`.

The recordings come from npm-license-tracker, which is a devDependency installed from its git tag, and the tests run
the license-compass CLI from source. A refactoring that changes the output of any of these runs fails a test. To point the tests at another build, set `GOLDEN_BIN=/path/to/cli.js`.

Four recordings differ from npm-license-tracker on purpose:

1. `04-policy-violation`: each violation has a `why:` line with the chain of packages that brought it in, and the
   message ends with how to add an exception.
2. `06-config-file`: a configuration file with npm-license-tracker's name still works, but a notice asks for the new
   name.
3. `10-incomplete-scan`: an incomplete scan exits with 2, not 1, so a pipeline can tell a broken install from a
   license that isn't allowed.
4. `02-all-formats` and `04-policy-violation`: the HTML report's footer names license-compass.

Re-record only when a change is intended, and read the diff of the snapshot files before you commit it:

```sh
npm run test:golden:update
```

No Node.js warnings are filtered. The scanner, license-checker-rseidelsohn 4.4.2, passes `undefined` to
`fs.existsSync` for packages it can't place, which Node.js 24 reports as `DEP0187`. `src/node/scanner.ts` answers
those calls itself while a scan runs. The scanner's 6.x line fixes this but needs Node.js 24 and npm 11, so the guard
stays until Node.js 24 is the oldest supported version.

## Where the code came from

license-compass started as three packages. Their tests came with their code, so every behaviour that existed
before is still covered.

**npm-license-tracker** provided the scanner, the policy, the configuration and the reports. Its tests are the bulk
of `test/*.test.ts`, and the golden tests above compare against it.

**license-compliance-gate** provided drift, several projects per run, dependency chains and its policy file:

| Gate tests | Here |
| ---------- | ---- |
| `policy.test.ts` (10) | `test/gate-config.test.ts`, against the translated `compliance.config.json` |
| `scan.test.ts` (10) | `test/gate-workspaces.test.ts`; `**` patterns now work where the gate skipped them |
| `adapter.test.ts` (5) | `buildReport` and `normalizeLicenses` in `test/units.test.ts` |
| `report.test.ts`, dependency chains | `test/chains.test.ts` |
| `report.test.ts`, one report for several projects | Not ported: each project gets its own reports |
| `report.test.ts`, SARIF | Not ported: SARIF output is planned after 1.0 |
| `lockfile.test.ts` (7) | Not ported: the lockfile mode was dropped, because lockfiles miss licenses |

**foss-notices-viewer** moved in whole, its tests folder for folder: `core/` to `test/core/notices/`, `export/` to
`test/report/`, and `cli/`, `react/` and `validation/` under the same names. Its fixtures are in
`test/fixtures/notices/`. Four things changed on the way:

- Excel files are written by `src/report/xlsx.ts`, about 90 lines on top of fflate, instead of exceljs, whose
  dependencies carried security advisories. exceljs is still a devDependency: the tests read the workbooks back
  with it.
- `validateByFormat` moved from `core` to `validation` and became synchronous, so `core` no longer pulls in ajv.
- The commands became subcommands of `license-compass`. Every error exits with 3; a failed `validate` or
  `diff --fail-on-change` exits with 1.
- A new format, `license-compass`, reads a scan's `npm_licenses.json`, so a scan opens in `NoticesViewer`.

## Security

Each threat has one place where it is handled, and a test that fails if that place stops working:

| Threat | Handled in | Test |
| ------ | ---------- | ---- |
| `##vso[`, `::` commands and terminal escapes in package metadata | `printable()`, when the report is built (`node/inventory.ts`) | `test/security.test.ts`, `test/safe-text.test.ts` |
| The same in an SBOM shown by the CLI, or in any message | `print()` and `printableJson()` in the CLI; the safe `Log` in `cli/bin.ts` | `test/cli/commands/list.test.ts`, `test/security.test.ts` |
| A `LICENSE` or `NOTICE` that links outside its package | `linksOutside()` in `node/fs.ts`, used by the scan and by `notices` | `test/security.test.ts`, `test/notices.test.ts` |
| `__proto__` keys, huge or deeply nested SBOM files | `core/notices/input.ts`, at every way in: format check, parsing, validation, the CLI | `test/core/notices/input.test.ts` |
| A `javascript:` link in an SBOM | `ExternalLink` in `ComponentRow.tsx`; no `dangerouslySetInnerHTML` anywhere | `test/react/components/ComponentRow.test.tsx` |
| An expired exception | `applyExceptions()` in `core/exceptions.ts` | `test/exceptions.test.ts` |

The scanner already skips a `LICENSE` that is a link; the check stays in case the scanner changes. To report a
vulnerability, see [SECURITY.md](SECURITY.md).

## Dependencies

Six runtime dependencies, each doing a job that a few lines of our own would do worse:

| Dependency | Why |
| ---------- | --- |
| `license-checker-rseidelsohn` | Reads the installed packages and their licenses |
| `commander` | The command line |
| `csv-stringify` | The CSV report, with correct quoting |
| `fflate` | Writes the Excel files, and reads Yarn's zip archives |
| `ajv` | Validates SPDX and CycloneDX files against their JSON Schemas |
| `json-source-map` | The line and column of a validation error. Its last release was in 2022, but it is small and has no dependencies; a position-tracking JSON parser of our own would add more risk than it removes |

React is an optional peer dependency. Runtime dependencies are pinned exactly, so an install never picks up an
unreviewed release. Before adding a dependency, check whether the standard library or one of these already does the job.

## Before a release

The tests run on small projects built for them. Before a release, run the built CLI on at least two real projects,
one installed with npm and one monorepo, and compare the results with npm-license-tracker's:

```sh
npm run build
node dist/cli.js /path/to/project --ci --format all --outputDir /tmp/check/compass
node node_modules/npm-license-tracker/dist/bin/npm-tracker.js --path /path/to/project --ci --format all --outputDir /tmp/check/tracker
```

The two `npm_licenses.json` files should list the same packages with the same values. Look into every difference:
either it is one of the intended changes listed in [MIGRATION.md](MIGRATION.md), or it is a bug. Then try `drift`,
`notices` and `init` on the same projects; run `init` on a copy, since it writes into the project. Keep the output
under `/tmp`, never inside the projects, and don't name private projects in an issue or a commit.

The checks before the first release found one bug this way: a version with build metadata (`16.14.0+4.13.0`) made
the scan stop as incomplete. It is fixed, and `test/completeness.test.ts` covers it.

## Releasing

Releases are published by the maintainer. Until 1.0, every release is a beta on npm's `next` tag, which
`publishConfig` in `package.json` sets, so that `npm install license-compass` doesn't pick one up by accident. One
caveat: npm points `latest` at the very first version of a package, whatever its tag. Check with
`npm view license-compass dist-tags` after the first publish; from the second release on, betas stay on `next`.

The package holds the build in `dist/`, the README, the license, and the changelog, migration and security notes.
`files` in `package.json` is the list of what goes in: anything not named there, such as `src/`, the tests or a stray
`.env`, stays out. There is no `.npmignore`, because npm ignores one at the root when `files` is set. Source maps are
not built. `test/dist.smoke.ts` packs the package and fails if anything else gets in, or if the JSON Schemas end up
in any entry but `validation`. To see the list yourself, run `npm pack --dry-run`.

1. Update `CHANGELOG.md`: give the entries a heading with the new version and the date.
2. Set the version: `npm version 0.1.0-beta.0 --no-git-tag-version`.
3. Commit, tag (`git tag v0.1.0-beta.0`) and push both.
4. Publish with `npm publish`. `prepublishOnly` runs every check first, and stops the release if one fails.
5. Check the result: `npm view license-compass dist-tags`, then `npx license-compass@next --version` in an empty
   folder.

For 1.0, remove `publishConfig.tag`, so that the release becomes `latest`, and deprecate the three older packages
as described in [MIGRATION.md](MIGRATION.md#what-happens-to-the-old-packages).
