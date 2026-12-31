# license-compass

license-compass tells you which licenses your Node project depends on, stops a build when one of them breaks
your rules, and writes the third-party notices you ship with your software. It also reads the SBOM files that
other tools and suppliers hand you, from the command line or in a React app.

It replaces three packages: [npm-license-tracker](https://github.com/amittkSharma/npm-license-tracker),
[license-compliance-gate](https://github.com/amittkSharma/license-compliance-gate) and
[foss-notices-viewer](https://github.com/amittkSharma/foss-notices-viewer). If you use one of them,
[MIGRATION.md](MIGRATION.md) covers the move.

> **Status:** beta, not yet published on npm. The commands below work as written once the first release is
> out; until then, keep using the packages above.

## Contents

- [Quick start](#quick-start)
- [Set a license policy](#set-a-license-policy)
- [In a build pipeline](#in-a-build-pipeline)
- [Adopting it in an existing project](#adopting-it-in-an-existing-project)
- [Third-party notices](#third-party-notices)
- [SBOM and notices files](#sbom-and-notices-files)
- [The React viewer](#the-react-viewer)
- [Configuration file](#configuration-file)
- [Options](#options)
- [Package managers and monorepos](#package-managers-and-monorepos)
- [Reading the report](#reading-the-report)
- [Using it from code](#using-it-from-code)
- [Security](#security)
- [Questions](#questions)

## Quick start

Install your dependencies the usual way (`npm ci`, `yarn install` or `pnpm install`), then run this in the project
folder:

```sh
npx license-compass --path . --format all
```

The tool reads `node_modules`, writes its reports and prints a summary:

```text
Output folder: /home/me/demo-shop/npm_licenses/demo-shop_2027-07-23_09-41-12
Wrote: json, csv, html, junit, markdown
License files: 188 copied; 3 packages have none
Packages: 191 (10 direct, 181 transitive), installed with npm 7 or newer
Licenses: MIT 156, Apache-2.0 14, ISC 9, BSD-2-Clause 6, BSD-3-Clause 2, CC-BY-4.0 1, MIT AND Zlib 1, Python-2.0 1, 1 more
Policy: not checked (no --failOn or --onlyAllow rule)
```

Every run gets a folder of its own, so an earlier result is never overwritten:

```text
npm_licenses/
└── demo-shop_2027-07-23_09-41-12/
    ├── npm_licenses.json        the full report
    ├── npm_licenses.html        search, filter and sort; opens license files in a side panel
    ├── npm_licenses.md          for a wiki page or a pull request
    ├── npm_licenses.csv         for Excel
    ├── npm_licenses.junit.xml   for the test results view of your CI
    └── licenses/                a copy of each package's license file
```

Open `npm_licenses.html` in a browser to look around, and add `npm_licenses/` to your `.gitignore`.

You need Node.js 22.12 or newer. Nothing else is needed: license-compass never runs your package manager and makes
no network requests.

## Set a license policy

A report tells you what you have. A policy turns it into a check that can fail a build. The quickest start is to
let the tool write one for you:

```sh
npx license-compass init
```

`init` scans the project and writes a `license-compass.json` that allows every license in use today:

```json
{
  "onlyAllow": ["0BSD", "Apache-2.0", "BSD-2-Clause", "BSD-3-Clause", "ISC", "MIT"]
}
```

From then on, `npx license-compass` fails as soon as a dependency brings in any other license. Read the list
before you commit it: `init` records what is there, not what should be. If the list includes a strong copyleft
license, `init` prints a note. A package whose license it can't read becomes an [exception](#exceptions) whose
reason starts with `TODO`, so that someone has to look at it.

You can also write the rules yourself, on the command line or in the [configuration file](#configuration-file):

- `--onlyAllow` lists what is allowed; every other license fails the check.
- `--failOn` lists what is not allowed; everything else passes.

```sh
npx license-compass --path . --onlyAllow "MIT;ISC;BSD-2-Clause;BSD-3-Clause;Apache-2.0"
npx license-compass --path . --failOn "GPL-3.0-only;GPL-3.0-or-later"
```

When a package breaks the rule, the reports are still written, and the output ends with the package, the rule and
the chain of dependencies that brought it in:

```text
Policy: failed, 1 package
Error: License policy violated by 1 package(s):
  some-lib:2.1.0 (GPL-3.0-only): not allowed by the onlyAllow list
    why: demo-shop → report-kit@1.4.0 → some-lib@2.1.0 (production)
To allow a package anyway, add it to "exceptions" in license-compass.json, with a reason.
```

The `why` line is usually the useful part. Here the fix is not in `some-lib` but in the decision to use
`report-kit`.

License expressions are evaluated as they are meant. `MIT OR GPL-3.0` passes `--onlyAllow MIT`, because `OR` lets
you choose. `MIT AND Zlib` does not, because both licenses apply. `--failOn` is stricter: a blocked license anywhere
in the expression fails the check.

License ids are compared without regard to case, but otherwise exactly: `GPL-3.0` does not match `GPL-3.0-only`.
The presets below include both forms, which makes them the safer way to name a license family.

### Ready-made license lists

Instead of typing every license id, use a preset. Presets start with `@` and mix freely with your own ids:

```sh
npx license-compass --path . --onlyAllow "@permissive;Python-2.0"
npx license-compass --path . --failOn "@strong-copyleft;@unknown"
```

| Preset             | Licenses                                                                                              |
| ------------------ | ----------------------------------------------------------------------------------------------------- |
| `@permissive`      | MIT, MIT-0, ISC, BSD-2-Clause, BSD-3-Clause, 0BSD, Apache-2.0, BlueOak-1.0.0, Zlib, Unlicense, CC0-1.0, Python-2.0 |
| `@weak-copyleft`   | LGPL-2.0, LGPL-2.1, LGPL-3.0, MPL-1.1, MPL-2.0, EPL-1.0, EPL-2.0, CDDL-1.0, CDDL-1.1                   |
| `@strong-copyleft` | GPL-1.0, GPL-2.0, GPL-3.0, AGPL-1.0, AGPL-3.0, EUPL-1.1, EUPL-1.2                                      |
| `@unknown`         | UNKNOWN, UNLICENSED, No information found                                                              |

The GPL, LGPL and AGPL entries also match their `-only` and `-or-later` forms. A misspelled preset stops the run
instead of quietly matching nothing.

The lists change only in a major release, so an update never loosens your policy behind your back. CC-BY-4.0 is
left out of `@permissive` on purpose: it is a content license with attribution terms, and the decision is yours.
The presets are a common starting point, not legal advice.

### Exceptions

Sometimes a package breaks the rule and you keep it anyway: a build tool that never ships, or a library you are
about to replace. Record that as an exception, with the reason:

```json
{
  "onlyAllow": ["@permissive"],
  "exceptions": [
    {
      "package": "some-gpl-tool@2",
      "reason": "Build tool only; never shipped. Approved by legal, ticket LEGAL-142.",
      "expires": "2027-12-31"
    }
  ]
}
```

- `package` is a name, `name@major` or `name@version`. `some-gpl-tool@2` covers every 2.x release and nothing
  else, so a major upgrade gets looked at again.
- `reason` is required. An exception nobody can explain a year later is one nobody dares to remove.
- `expires` is optional. The exception holds through that day. After it, the exception allows nothing: the run
  fails and names it, so a temporary decision can't quietly become a permanent one.

The summary lists every package an exception let through. An exception that no longer matches anything, because the
package was upgraded or removed, gets a warning so it can be deleted.

## In a build pipeline

Two options do most of the work in CI:

- A policy (`--onlyAllow`, `--failOn` or a configuration file) turns the report into a check.
- `--ci` writes the reports straight into `npm_licenses/` (or `--outputDir`) instead of a new dated folder, so their
  path is the same on every run, and it skips copying the license files. Each run replaces the previous reports;
  other files in the folder are left alone.

### GitHub Actions

```yaml
- run: npm ci
- run: npx license-compass --path . --ci --production --format html,markdown --onlyAllow "@permissive"
- uses: actions/upload-artifact@v4
  if: always()
  with:
    name: license-report
    path: npm_licenses
```

### Azure DevOps

The JUnit report puts every package in the Tests tab, with the packages that break the rule as failed tests.

```yaml
steps:
  - script: npx license-compass --path "$(Build.SourcesDirectory)" --ci --production --format html,junit --onlyAllow "@permissive"
    displayName: License check

  - task: PublishTestResults@2
    condition: succeededOrFailed()
    inputs:
      testResultsFormat: JUnit
      testResultsFiles: npm_licenses/npm_licenses.junit.xml
      testRunTitle: License check

  - task: PublishPipelineArtifact@1
    condition: succeededOrFailed()
    inputs:
      targetPath: npm_licenses
      artifact: license-report
```

Keep `succeededOrFailed()` (or `if: always()` on GitHub) on the publishing steps. When the check fails, the scan
step exits with 1, and that is exactly when you want the report.

### Exit codes

| Code | Meaning |
| ---- | ------- |
| 0    | Done, and no rule was broken. |
| 1    | A license rule was broken. The reports are written first, so you can see why. |
| 2    | The scan is incomplete: a dependency isn't installed, or can't be read. Nothing is written, because a report that leaves packages out is worse than none. The message names the packages and the install command. `--allowIncomplete` writes the report anyway, with a warning. |
| 3    | Anything else: a wrong option, a broken configuration file, a folder that can't be written. |

Several projects can be checked in one run, and each gets its own reports:

```sh
npx license-compass apps/web apps/api --ci --failOn "@strong-copyleft"
```

Every project is scanned, even after one fails, and the exit code is the most serious of their results.

## Adopting it in an existing project

A large project rarely passes a strict policy on the first day, and a check that fails from the start gets switched
off. `drift` lets you start from where you are. It compares the dependencies with a baseline and fails only when a
license appears that wasn't there before:

```sh
npx license-compass drift                    # first run: saves license-compass.baseline.json
npx license-compass drift                    # later runs: exit 1 if a license is new since then
npx license-compass drift --update-baseline  # accept the changes after review
```

Commit the baseline file. Accepting a change then shows up in the code review, where it belongs. When an upgrade
brings in a new license, the output says which package, and how it got in:

```text
Changed: 1
  ~ report-kit: 1.4.0 -> 1.5.0 (license MIT -> MPL-2.0)
New licenses: MPL-2.0
  report-kit:1.5.0 (MPL-2.0)
    why: demo-shop → report-kit@1.5.0 (production)
Error: 1 license is new since the baseline: MPL-2.0. Check it, then accept with --update-baseline
```

`--fail-on-change` fails on any change at all, including a version bump that keeps its license. The exit codes are
those of a scan: 1 for a new license, 2 for an incomplete scan, 3 for an error.

## Third-party notices

Most open source licenses ask for their text and copyright notice to travel with your software. `notices` writes
that file:

```sh
npx license-compass notices --production                    # THIRD_PARTY_NOTICES.txt
npx license-compass notices --production --out NOTICES.md   # Markdown, for a website or an About page
```

Each package appears with its version, its license, where its source lives, the full text of its license file and,
where the package has one, its `NOTICE` file, which the Apache License requires you to pass on.

Use `--production`: only what your software needs at run time ships with it. A package without a license file is
listed with its license name, and the run prints which ones they are, so you can fill the gap by hand.

## SBOM and notices files

The same tool reads the files other tools produce: an SBOM from your build, a supplier's notices report, or a
license-compass report from another team.

| Format | `--format` | Typical source |
| ------ | ---------- | -------------- |
| SPDX 2.x JSON | `spdx` | `syft -o spdx-json`, most composition-analysis tools |
| CycloneDX JSON | `cyclonedx` | `cyclonedx-npm`, `syft -o cyclonedx-json` |
| generate-license-file output | `generate-license-file` | The npm package of that name |
| Black Duck notices report | `black-duck` | Black Duck's plain-text export |
| license-compass report | `license-compass` | `npm_licenses.json` from a scan |

```sh
npx license-compass validate sbom.spdx.json -f spdx           # every problem, with its line number
npx license-compass list sbom.spdx.json -f spdx --group-by risk
npx license-compass diff before.json after.json -f cyclonedx --fail-on-change
npx license-compass report sbom.spdx.json -f spdx -o notices.xlsx
npx license-compass parse sbom.spdx.json -f spdx | jq '.components | length'
```

SPDX files are checked against the official SPDX 2.3 JSON Schema and CycloneDX files against the CycloneDX 1.5
schema. A CycloneDX 1.6 file, which recent tools write by default, can be read, listed and compared, but `validate`
rejects it; ask your tool for 1.5 output if you need validation. The other formats have no schema, so they are checked against the structure the reader depends on. A valid
file is not necessarily a correct one: validation won't notice a well-formed but wrong license id.

`validate` exits with 1 when it finds an error (or a warning, with `--fail-on warning`), and `diff --fail-on-change`
when anything changed, so both work as CI checks.
`license-compass <command> --help` lists every option of a command.

## The React viewer

To show a notices file in an app, such as an "Open source licenses" page or an internal compliance dashboard, use
the viewer. It needs React 18 or newer, an optional peer dependency, so command-line users never install it.

```tsx
import { NoticesViewer } from 'license-compass/react';
import 'license-compass/styles.css';

<NoticesViewer adapter="spdx" document={fileText} />;
```

Given the raw text and its format, the viewer validates and reads the file itself, then shows a searchable list
with each package's license text and copyright, a choice of grouping, and an Export button for Excel or JSON. The
schemas are loaded only when a file is validated, so a page that shows an already parsed document doesn't pay for
them.

| Component | Use |
| --------- | --- |
| `NoticesViewer` | The complete viewer, for raw text (with `adapter`) or a parsed document |
| `NoticesFileUpload` | A format picker and file upload that feeds the viewer |
| `DiffView` | What changed between two releases |
| `ValidationReportView` | The problems `validate` found, with line numbers |
| `useNotices` | The search, grouping and paging logic without the markup, for a UI of your own |

Licenses are sorted into risk tiers: permissive, weak copyleft, copyleft, proprietary and unknown. Pass
`licenseRiskMap` to move a license to another tier, for instance an internal license to `proprietary`. The default
tiers are a reasonable starting point, not legal advice.

## Configuration file

Once a project has settled on its rules, keep them in a file next to `package.json` rather than in every pipeline.
Name it `license-compass.json`:

```json
{
  "production": true,
  "format": ["html", "junit"],
  "onlyAllow": ["@permissive", "Python-2.0"],
  "excludePackages": ["my-internal-lib"],
  "clarificationsFile": "licenses/clarifications.json",
  "exceptions": [{ "package": "some-gpl-tool@2", "reason": "Build tool only; never shipped." }]
}
```

If you would rather not add a file, put the same object under a `"licenseCompass"` key in `package.json`. Having
both is an error, so there is never a doubt about which one counts. The command then needs only the path:

```sh
npx license-compass --path . --ci
```

- **Options:** `format` (a list, or `"all"`), `outputDir`, `ci`, `licenseFiles`, `production`, `failOn`,
  `onlyAllow`, `exceptions`, `excludePrivatePackages`, `excludePackages`, `clarificationsFile` and
  `allowIncomplete`. They mean the same as on the command line, with lists written as JSON arrays.
- **The command line wins.** An option given there replaces the file's value, a whole list included. A `true` in
  the file can't be switched off from the command line; use `--no-config` or `--config <other file>` for that.
- **Where it is found:** in the scanned folder, then, for a workspace member, in the workspace root. Never further
  up, so a stray file in a home folder can't change a scan.
- **Relative paths** are relative to the file, so the result doesn't depend on where the command runs.
- **Checked strictly.** A misspelled option, a wrong type or broken JSON stops the run before anything is scanned,
  with a suggestion where one helps:

  ```text
  Error: license-compass.json: unknown option "onlyallow". Did you mean "onlyAllow"? ...
  ```

  An empty `failOn` or `onlyAllow` list is refused too, because it would turn the check off without a word.

**Who can change the rules.** The file lives in the repository, so anyone who can change the code can also widen
`onlyAllow` or add an exception. If the check guards your releases, make changes to it need a review: on GitHub, a
line in `.github/CODEOWNERS` and "Require review from Code Owners" in the branch protection of your main branch.

```text
/license-compass.json  @your-org/legal-reviewers
```

The files of the older tools are still read: `license-tracker.json` (or `"licenseTracker"` in `package.json`) as it
is, and license-compliance-gate's `compliance.config.json`, translated. Each prints a one-line notice saying what to
change. [MIGRATION.md](MIGRATION.md) has the details.

## Options

| Option | What it does |
| ------ | ------------ |
| `[folders...]` or `--path <folder>` | The project to scan, the folder with `package.json`. Give several folders to check several projects. |
| `--format <list>` | Reports to write besides the JSON: `csv`, `html`, `junit`, `markdown`, or `all`. Example: `--format html,csv`. |
| `--outputDir <folder>` | Where the results go. Default: `npm_licenses` inside the project. |
| `--ci` | Write the reports straight into the output folder, the same path every run, and copy no license files. |
| `--noLicenseFiles` | Don't copy the license files. The reports are the same. |
| `--production` | Leave out devDependencies and everything only they need. Installed peer dependencies stay, as they load at run time. |
| `--onlyAllow <list>` | Exit with 1 unless every package's license is covered. Example: `"@permissive;Python-2.0"`. |
| `--failOn <list>` | Exit with 1 if a package has one of these licenses. Example: `"@strong-copyleft"`. |
| `--excludePrivatePackages` | Leave out packages marked `"private": true`. |
| `--excludePackages <list>` | Leave out packages: `name`, `name@major` or `name@version`, separated by `;`. Scopes aren't matched: `@types` doesn't exclude every `@types/*` package. |
| `--clarificationsFile <file>` | A JSON file that states the licenses of packages the tool can't identify. |
| `--allowIncomplete` | Write the report even if some dependencies are missing or unreadable. A warning lists them. |
| `--config <file>`, `--no-config` | Read options from this file, or from none. |
| `--no-color` | No colour in the output. It is also off when `NO_COLOR` is set, or when the output isn't a terminal. |

`--format` takes a comma-separated list; `--failOn`, `--onlyAllow` and `--excludePackages` take `;`. The older flags
`--isExcel`, `--isHtml`, `--isJunit` and `--isMarkdown` still work.

A clarifications file states a license the tool can't work out, keyed by `name@version`:

```json
{ "some-package@1.2.3": { "licenses": "MIT" } }
```

Prefer exact versions. An exact key stops applying when the package is upgraded, so the new version's license gets
looked at again instead of inheriting the old answer. An entry that matches nothing installed is reported.

## Package managers and monorepos

| Package manager | Supported |
| --------------- | --------- |
| npm | Yes |
| Yarn 1 | Yes |
| Yarn 2 and later, `node_modules` or Plug'n'Play | Yes |
| pnpm, default or `hoisted` layout | Yes |
| Bun | Not tested |

There is nothing to configure. The tool reads the installed files to see how the dependencies were laid out, and
every report records the package manager and, where it can tell, its version.

**Monorepos.** Run the tool in the workspace root. It finds the members from `workspaces` in `package.json` or from
`pnpm-workspace.yaml`. Members are your own code, so they aren't listed; the summary counts them. What they depend on
is reported, and `--production` follows the dependencies of every member, not only the root's, which matters when
the root `package.json` holds nothing but tooling. You can also run it in a single member to report only that
member. With Yarn Plug'n'Play, run it in the root.

## Reading the report

Each package has the same fields in every format. From the JSON:

```json
"express:4.22.3": {
  "package name": "express",
  "licenses": "MIT",
  "download url": "https://github.com/expressjs/express",
  "license file": "/home/me/demo-shop/node_modules/express/LICENSE",
  "publisher": "TJ Holowaychuk",
  "description": "Fast, unopinionated, minimalist web framework",
  "programming language": "JavaScript",
  "package version": "4.22.3",
  "publisher contact information": "tj@vision-media.ca",
  "dependencyType": "direct"
}
```

`direct` means your `package.json` asks for the package, in any of its dependency lists; in a monorepo, a member's
`package.json` counts too. Everything else is `transitive`. In names and keys, a scope's `/` becomes `-`:
`@babel/core` is listed as `@babel-core`.

Some values need a second look:

- `UNKNOWN`: the package states no license and has no license file. Check it, then record the answer in a
  clarifications file.
- A trailing `*`, as in `BSD*`: the package gave no standard license name, so the license was recognised from its
  text. Policies treat `MIT*` like `MIT`, but a guess can be wrong. Whenever a guess is what let a package pass, the
  summary lists it under `Check by hand`.
- `No information found`: the package doesn't provide that detail.
- `none` as the license file: there is no license file. A README counts only when it contains the license text.

Two runs on an unchanged project write byte-identical JSON, so a diff of that file shows only real changes.

## Using it from code

| Import | What it holds | Runs in |
| ------ | ------------- | ------- |
| `license-compass` | The policy check (`checkLicensePolicy`, with `expandPresets` for `@` presets), exceptions, the drift comparison, and the SBOM readers | Node and browsers |
| `license-compass/node` | `run`, `runProjects`, `scanProject`, `drift`, `writeNotices`, `initConfig` | Node |
| `license-compass/validation` | `validateByFormat`, and one validator per format | Node and browsers |
| `license-compass/report` | `exportNoticesToExcel`, `exportNoticesToJson`, `exportValidationReportToExcel` | Node and browsers |
| `license-compass/react` | The viewer's components and hooks | React 18 or newer |
| `license-compass/styles.css` | The viewer's styles | Browsers |

Both `import` and `require` work, and TypeScript types are included.

```ts
import { LicensePolicyError, run } from 'license-compass/node';

try {
  const { outputFolder } = await run({
    path: '/path/to/project',
    formats: ['html', 'markdown'],
    production: true,
    onlyAllow: ['@permissive'],
    // config: true reads license-compass.json; options given here win
  });
  console.log(`Reports are in ${outputFolder}`);
} catch (err) {
  // the reports are written before the policy is checked, so they exist here too
  if (err instanceof LicensePolicyError) console.error(err.violations, err.outputFolder);
  else throw err;
}
```

`run()` prints its summary through `console`, unless you pass a logger of your own as the second argument, an
object with `info(line)` and `warn(line)`. It reads a configuration file only when asked to, with `config`.

Reading an SBOM works the same in a browser:

```ts
import { parseByFormat } from 'license-compass';
import { validateByFormat } from 'license-compass/validation';

const report = validateByFormat('cyclonedx', text);
if (report.valid) console.log(parseByFormat('cyclonedx', text).components.length);
```

## Security

license-compass reads files written by strangers: the `package.json` and license files of every dependency, and
SBOMs from outside your team. It treats them that way.

- Values from those files are printed without terminal escape sequences or CI logging commands (`##vso[...]`,
  `::set-output`), so a package can't steer your build log.
- A license or `NOTICE` file that links to somewhere outside its package is never read, copied or quoted.
- SBOM files are limited in size (64 MB) and nesting (100 levels), and keys such as `__proto__` are dropped as they
  are read.
- The HTML report and the React viewer show the files' text as text, and link only to `http` and `https` addresses.
- In the CSV report, a cell that starts with `=`, `+`, `-` or `@` is kept from being read as an Excel formula.

To report a vulnerability, see [SECURITY.md](SECURITY.md).

## Questions

**Does it change my project?** No. A scan only reads, and writes into its output folder. `init` and `notices` each
write the one file they are named for, and `init` never replaces an existing configuration.

**Is the HTML report safe to share?** It is one self-contained file that loads nothing from the web. Its license
file column shows paths from the machine that ran the scan.

**Which systems is it tested on?** Linux in CI with Node.js 22 and 24, and macOS by hand. Windows should work, since
all path handling goes through Node.js, but it isn't tested yet.

**How do I know the results are right?** Ten command lines are checked against recordings of npm-license-tracker's
output on small test projects, and before each release the tool runs on real projects and is compared with
npm-license-tracker package by package.
[DEVELOPMENT.md](DEVELOPMENT.md) describes the tests.

## Contributing

Issues and pull requests are welcome. [DEVELOPMENT.md](DEVELOPMENT.md) explains how the code is laid out and how to
run the checks.

## License

[MIT](LICENSE)
