# Development

```sh
npm ci
npm run lint
npm run typecheck
npm test               # unit, golden and React (jsdom) tests
npm run check:package  # build, then check the package shape with publint
npm run test:dist      # build, then load dist/ the way a dependent project would
```

Node 22.12 or newer (the CLI `require`s the ESM-only parts of its dependencies).

## Layout

The code is in four layers. Each imports only from the layers below it:

| Folder | Holds | May import |
|---|---|---|
| `src/cli` | Command-line parsing, exit codes, printing errors | everything below |
| `src/node` | Everything that touches the file system: scanning, config files, writing the output | `report`, `core` |
| `src/react` | `NoticesViewer` and its parts | `validation`, `report`, `core` |
| `src/report` | The CSV, HTML, JUnit and Markdown renderers (strings in, strings out), the Excel and JSON exports | `core` |
| `src/validation` | Checks a notices file (SPDX, CycloneDX, the scan report) against its schema, with line numbers | `core` |
| `src/core` | The report model, the license policy, the summary; `core/notices` reads SBOMs and scan reports | nothing, not even `node:*` |

`license-compass` (from `src/index.ts`) exports `core` only, so it works in a browser.
`license-compass/validation`, `/report`, `/react` and `/styles.css` are browser-safe too. The React hook
loads `license-compass/validation` with `import()`, so the schemas are fetched only when a file is checked.
`license-compass/node` adds `run()` and `scanProject()`. The library never writes to the console itself.
`run()` takes a `Log` (`console` by default) for its summary and warnings.

## Golden tests

`test/golden/golden.test.ts` runs 10 representative npm-license-tracker 4.1.1 command lines on projects built
offline (npm, an npm workspace monorepo, pnpm, Yarn Plug'n'Play) and compares the exit code, the console
output and every report file with the recordings in `test/golden/snapshots/`. Temporary folders and dates
are replaced by `{ROOT}`, `{OUT}`, `{RUN-TIME}`, `{DATE}` and `{TIMESTAMP}`.

They were recorded from npm-license-tracker 4.1.1. The devDependency is now 4.1.4 (installed from its git tag),
whose fixes don't touch these cases, so it still matches every recording but the three below. Since
phase 2 they run the license-compass CLI from source, so moving code around can't change what users get
without someone noticing. Point them at another CLI with `GOLDEN_BIN=/path/to/cli.js npm test`.

Three recordings differ from 4.1.1 on purpose:

1. `06-config-file`: a config file with npm-license-tracker's name (`license-tracker.json`, or a
   `"licenseTracker"` key in package.json) still works, but a notice on stderr asks for a rename.
2. `10-incomplete-scan`: an incomplete scan exits with 2, not 1, so a pipeline can tell
   "the install is broken" from "a license is not allowed".
3. `04-policy-violation`: each violation has a `why:` line, the chain of packages that brings it in, and the message ends with how to add an exception
   (console, HTML and JUnit).

No Node warnings are filtered any more. From Node 24, the scanner (`license-checker-rseidelsohn` 4.4.2)
triggered `DEP0187` (an `undefined` path passed to `fs.existsSync`) for packages it can't place.
`src/node/scanner.ts` now answers those calls itself while a scan runs. Its 6.x line fixes this but needs
Node 24 and npm 11, so the guard stays until Node 24 is the oldest supported version.

Re-record only when a change is intended, and review the diff of the snapshot files before committing:

```sh
npm run test:golden:update
```

## Tests from license-compliance-gate

| Gate test file | Here |
|---|---|
| `policy.test.ts` (10) | `test/gate-config.test.ts`, against the translated `compliance.config.json` |
| `scan.test.ts` (10) | `test/gate-workspaces.test.ts`; `**` patterns now work where the gate skipped them |
| `adapter.test.ts` (5) | Covered by `buildReport` / `normalizeLicenses` in `test/units.test.ts` |
| `report.test.ts`: dependency chains | `test/chains.test.ts` (the `why:` line) |
| `report.test.ts`: per-repo reports in one file | Not ported: each project gets its own reports; one combined file waits for a user asking |
| `report.test.ts`: SARIF, Excel | SARIF is after 1.0; the viewer's Excel export covers notices (`test/report/excel.test.ts`) |
| `lockfile.test.ts` (7) | Not ported: the lockfile mode is dropped (lockfiles miss licenses) |

## Code from foss-notices-viewer

Its tests moved with it, folder for folder: `core/` → `test/core/notices/`, `cli/`, `export/` → `test/report/`,
`react/`, `validation/`; fixtures are in `test/fixtures/notices/`. What changed on the way:

- The Excel files are written by `src/report/xlsx.ts` (about 80 lines on fflate) instead of exceljs, whose
  `unzipper` dependency had a high-severity advisory. exceljs is still a dev dependency: the tests read the
  workbooks back with it.
- `validateByFormat` moved from `core` to `validation` and is synchronous; `core` no longer pulls in ajv.
- The CLI commands (`validate`, `parse`, `list`, `report`, `diff`) are subcommands of `license-compass`. A word
  that is not a command is read as a folder to scan. Every error exits 3; a failed `validate` or
  `diff --fail-on-change` exits 1.
- New format `license-compass`: the scan's `npm_licenses.json`, so a scan opens in `NoticesViewer`.
  Its tests: `test/core/notices/licenseCompass.test.ts`.

## Security fixtures (phase 5)

| Threat | Where it is handled | Test |
|---|---|---|
| `##vso[`, `::` commands and ANSI escapes in package metadata | `printable()` when the report is built (`node/inventory.ts`) | `test/security.test.ts`, `test/safe-text.test.ts` |
| The same in an SBOM shown by the viewer CLI, or in a scan message | `print()` and `printableJson()` for the viewer CLI (only the CLI's own colour codes survive); a safe `Log` in `cli/bin.ts` | `test/cli/commands/list.test.ts` |
| A `LICENSE` or `NOTICE` that links outside its package (to the project's `.env`, say) | `linksOutside()` (`node/fs.ts`), used by the scan and by `notices` | `test/security.test.ts`, `test/notices.test.ts` |
| `__proto__`, huge or deeply nested SBOM files | `core/notices/input.ts`, at every way in: format check, parse, validation, CLI read | `test/core/notices/input.test.ts` |
| A `javascript:` link in an SBOM | `ExternalLink` in `ComponentRow.tsx`; no `dangerouslySetInnerHTML` anywhere | `test/react/components/ComponentRow.test.tsx` |
| An expired exception | `applyExceptions()` (`core/exceptions.ts`) | `test/exceptions.test.ts` |

The scanner already skips a `LICENSE` that is a link; the check in the scan stays in case the scanner changes.

## Dependency review (phase 1)

The plan lists 8 runtime dependencies. Two were checked:

| Dependency | Used for | Decision |
|---|---|---|
| `ajv-formats` | The `date-time` (18 uses) and `uri` (1 use) formats in the vendored CycloneDX schemas | **Drop** when the viewer code moves in (phase 4): register the two formats with `ajv.addFormat`, the way `iri-reference` and `idn-email` already are |
| `json-source-map` | Line and column of a schema error in the validated file | **Keep for now.** Last release 2022, no dependencies, small. Writing a position-tracking JSON parser is more risk than it removes. Revisit if it ever needs a fix |

Result after phase 4: 6 runtime dependencies (commander, csv-stringify, fflate, license-checker-rseidelsohn,
ajv, json-source-map), with React as an optional peer dependency. exceljs was dropped too (see above).
