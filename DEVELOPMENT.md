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

`test/golden/golden.test.ts` runs 10 representative npm-license-tracker 4.1 command lines on projects built
offline (npm, an npm workspace monorepo, pnpm, Yarn Plug'n'Play) and compares the exit code, the console
output and every report file with the recordings in `test/golden/snapshots/`. Temporary folders and dates
are replaced by `{ROOT}`, `{OUT}`, `{RUN-TIME}`, `{DATE}` and `{TIMESTAMP}`.

They were recorded from npm-license-tracker 4.1.0 (installed from its git tag as a devDependency). From
phase 2 on they run against the license-compass CLI and must still pass, so moving the code in can't change
what users get without someone noticing. Point them at another CLI with `GOLDEN_BIN=/path/to/cli.js npm test`.

Re-record only when a change is intended, and review the diff of the snapshot files before committing:

```sh
npm run test:golden:update
```

Known difference to fix in phase 2: in tracker 4.1 the JSON of a Yarn Plug'n'Play scan lists packages in the
order their archives were read, which changes between runs. Case 09 therefore compares packages regardless
of order (`anyPackageOrder`); remove that once the order is fixed.

## Dependency review (phase 1)

The plan lists 8 runtime dependencies. Two were checked:

| Dependency | Used for | Decision |
|---|---|---|
| `ajv-formats` | The `date-time` (18 uses) and `uri` (1 use) formats in the vendored CycloneDX schemas | **Drop** when the viewer code moves in (phase 4): register the two formats with `ajv.addFormat`, the way `iri-reference` and `idn-email` already are |
| `json-source-map` | Line and column of a schema error in the validated file | **Keep for now.** Last release 2022, no dependencies, small. Writing a position-tracking JSON parser is more risk than it removes. Revisit if it ever needs a fix |

Result: 7 runtime dependencies (commander, csv-stringify, fflate, license-checker-rseidelsohn, ajv,
json-source-map, exceljs), with React as an optional peer dependency.
