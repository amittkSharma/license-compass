# Development

```sh
npm ci
npm run lint
npm run typecheck
npm test               # unit tests and the golden tests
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
| `src/report` | The CSV, HTML, JUnit and Markdown renderers (strings in, strings out) | `core` |
| `src/core` | The report model, the license policy, the summary | nothing, not even `node:*` |

`license-compass` (from `src/index.ts`) exports `core` only, so it works in a browser.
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
3. `04-policy-violation`: each violation has a `why:` line, the chain of packages that brings it in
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
| `report.test.ts`: SARIF, Excel | Not ported: SARIF is after 1.0, Excel comes with the viewer (phase 4) |
| `lockfile.test.ts` (7) | Not ported: the lockfile mode is dropped (lockfiles miss licenses) |

## Dependency review (phase 1)

The plan lists 8 runtime dependencies. Two were checked:

| Dependency | Used for | Decision |
|---|---|---|
| `ajv-formats` | The `date-time` (18 uses) and `uri` (1 use) formats in the vendored CycloneDX schemas | **Drop** when the viewer code moves in (phase 4): register the two formats with `ajv.addFormat`, the way `iri-reference` and `idn-email` already are |
| `json-source-map` | Line and column of a schema error in the validated file | **Keep for now.** Last release 2022, no dependencies, small. Writing a position-tracking JSON parser is more risk than it removes. Revisit if it ever needs a fix |

Result: 7 runtime dependencies (commander, csv-stringify, fflate, license-checker-rseidelsohn, ajv,
json-source-map, exceljs), with React as an optional peer dependency.
