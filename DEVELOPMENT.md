# Development

```sh
npm ci
npm run lint
npm run typecheck
npm test               # unit tests and the golden tests
npm run check:package  # build, then check the package shape with publint
```

Node 22 or newer.

## Golden tests

`test/golden/golden.test.ts` runs 10 representative npm-license-tracker 4.1.1 command lines on projects built
offline (npm, an npm workspace monorepo, pnpm, Yarn Plug'n'Play) and compares the exit code, the console
output and every report file with the recordings in `test/golden/snapshots/`. Temporary folders and dates
are replaced by `{ROOT}`, `{OUT}`, `{RUN-TIME}`, `{DATE}` and `{TIMESTAMP}`.

They were recorded from npm-license-tracker 4.1.1 (installed from its git tag as a devDependency). From
phase 2 on they run against the license-compass CLI and must still pass, so moving the code in can't change
what users get without someone noticing. Point them at another CLI with `GOLDEN_BIN=/path/to/cli.js npm test`.

One Node warning is filtered out: from Node 24, the scanner (`license-checker-rseidelsohn` 4.4.2) triggers
`DEP0187` (an `undefined` path passed to `fs.existsSync`) for packages it can't place, e.g. a missing dependency or a
pnpm / Plug'n'Play project. It isn't the tool's own output, and it differs by Node version. Any other warning still
fails the tests. Phase 2 has to stop the warning reaching users.

Re-record only when a change is intended, and review the diff of the snapshot files before committing:

```sh
npm run test:golden:update
```

## Dependency review (phase 1)

The plan lists 8 runtime dependencies. Two were checked:

| Dependency | Used for | Decision |
|---|---|---|
| `ajv-formats` | The `date-time` (18 uses) and `uri` (1 use) formats in the vendored CycloneDX schemas | **Drop** when the viewer code moves in (phase 4): register the two formats with `ajv.addFormat`, the way `iri-reference` and `idn-email` already are |
| `json-source-map` | Line and column of a schema error in the validated file | **Keep for now.** Last release 2022, no dependencies, small. Writing a position-tracking JSON parser is more risk than it removes. Revisit if it ever needs a fix |

Result: 7 runtime dependencies (commander, csv-stringify, fflate, license-checker-rseidelsohn, ajv,
json-source-map, exceljs), with React as an optional peer dependency.
