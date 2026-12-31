# license-compass

License compliance for Node projects: scan your dependencies, enforce a license policy in CI, write the
third-party notices you ship, and read SBOMs.

> **Status: under construction.** Nothing is published yet. `license-compass` brings together
> [npm-license-tracker](https://github.com/amittkSharma/npm-license-tracker),
> [license-compliance-gate](https://github.com/amittkSharma/license-compliance-gate) and
> [foss-notices-viewer](https://github.com/amittkSharma/foss-notices-viewer). Until its first release,
> use those packages.

## Start with a policy

```sh
npx license-compass init     # writes license-compass.json: every license in use today is allowed
npx license-compass          # from now on, a dependency with any other license fails the run (exit 1)
```

A package whose license can't be read goes into `exceptions` with a TODO reason, rather than allowing
`UNKNOWN` for every package.

## Exceptions

Allow a package that breaks the policy, and say why:

```json
{
  "onlyAllow": ["@permissive"],
  "exceptions": [
    { "package": "some-gpl-tool@2", "reason": "build tool only, never shipped", "expires": "2027-06-30" }
  ]
}
```

`package` is `name`, `name@major` or `name@version`. `reason` is required. After `expires`, the exception allows
nothing and the run fails, naming it. An exception that allows nothing gets a warning.

## Third-party notices

```sh
npx license-compass notices --production                     # THIRD_PARTY_NOTICES.txt
npx license-compass notices --production --out NOTICES.md    # Markdown
```

Every dependency with its license text and NOTICE file, to ship with your software.

## Drift

`license-compass drift` compares the dependencies with a baseline file and fails only when a license is new
since then, so an existing project can adopt it without fixing everything first:

```sh
npx license-compass drift            # first run: saves license-compass.baseline.json; commit it
npx license-compass drift            # later runs: exit 1 if a license appeared since the baseline
npx license-compass drift --update-baseline   # accept the changes
```

`--fail-on-change` fails on any change instead. license-compliance-gate's `.compliance/baseline.json` is read
with `--baseline`.

## Viewing notices

Read an SBOM or a scan report from the command line:

```sh
npx license-compass list npm_licenses.json -f license-compass
npx license-compass validate bom.json -f cyclonedx
npx license-compass report sbom.spdx.json -f spdx -o notices.xlsx
```

Or show it in a React app (React 18 or newer):

```tsx
import { NoticesViewer } from 'license-compass/react';
import 'license-compass/styles.css';

<NoticesViewer adapter="license-compass" document={jsonText} />;
```

Formats: `spdx`, `cyclonedx`, `generate-license-file`, `black-duck` and `license-compass` (a scan's `npm_licenses.json`).

## Exit codes

| Code | Meaning |
|---|---|
| 0 | Done; no license rule was broken |
| 1 | A `--failOn` / `--onlyAllow` rule was broken (the reports are still written) |
| 2 | The scan is incomplete: a dependency isn't installed, or couldn't be read. Nothing was written |
| 3 | Bad usage, config or input, or the output couldn't be written |

With several projects (`license-compass apps/web apps/api`), every project is scanned and the exit code is
the most serious of their results. npm-license-tracker used 1 for all failures.

## Security

Package metadata and SBOM files are untrusted input: license-compass prints them without terminal escapes or
CI logging commands, never reads a license or NOTICE file that links outside the project, and limits the size
and nesting of SBOM files. See [SECURITY.md](SECURITY.md) to report a vulnerability.

## License

[MIT](LICENSE)
