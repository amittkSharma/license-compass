# Changelog

All notable changes to license-compass are listed here. The project follows [semantic versioning](https://semver.org):
before 1.0, a minor release may still change behaviour, and the changelog says so when it does.

## 0.1.0-beta.0 (unreleased)

The first release. license-compass combines npm-license-tracker 4.1, license-compliance-gate 0.1 and
foss-notices-viewer 0.1 into one package; [MIGRATION.md](MIGRATION.md) explains the move from each.

### From npm-license-tracker

- The scanner for npm, Yarn (classic, Berry and Plug'n'Play) and pnpm, including monorepos and `--production`.
- The JSON, CSV, HTML, Markdown and JUnit reports, with the same file and folder names.
- `failOn` and `onlyAllow` with license expressions and presets, the configuration file and clarifications.
- Faster scans: each `package.json` is read once per run. A 3,270-package Yarn monorepo that took 9 s with
  npm-license-tracker 4.1.5 takes 5 s.
- Fixed: a package reachable through a symlink (a workspace member linked into `node_modules`) is reported under the
  same folder on every run.
- The HTML report's footer names license-compass.

### From license-compliance-gate

- `drift`: fail only on licenses that are new since a saved baseline. Reads the gate's baseline.
- Several projects in one run.
- Every violation names the chain of dependencies that brought the package in.
- `compliance.config.json` is read and translated, with a notice that shows the equivalent configuration.

### From foss-notices-viewer

- The readers and validators for SPDX, CycloneDX, generate-license-file and Black Duck files.
- The `validate`, `parse`, `list`, `report` and `diff` commands.
- The React viewer and its components, in `license-compass/react`.
- Fixed: a license guessed from its text no longer reads LGPL, AGPL or MPL-2.0 as GPL.
- Fixed: a Black Duck section keeps every copyright line, not only the first.

### New

- `init` writes a starting policy that allows every license in use today.
- `exceptions` allow a package to break the policy, with a required reason and an optional expiry date. An expired
  exception fails the run.
- `validate` checks CycloneDX 1.6 files against the 1.6 schema. foss-notices-viewer rejected them.
- `notices` writes the third-party notices file: every dependency's license text and `NOTICE` file.
- The scan's own report is a format the viewer reads, so a scan opens in `NoticesViewer`.
- Exit codes tell the failures apart: 1 for a broken rule, 2 for an incomplete scan, 3 for any other error.

### Security

- Package metadata and SBOM contents are printed without terminal escapes or CI logging commands.
- A license or `NOTICE` file that links outside its package is never read or copied.
- SBOM files are limited in size and nesting, and `__proto__`-style keys are dropped while reading.
- The React viewer links only to `http` and `https` addresses.
- Excel files are written without exceljs, whose dependencies carried security advisories.

### Fixed, compared with the original packages

- A package version with build metadata (`16.14.0+4.13.0`) no longer makes the scan incomplete, and is kept by
  `--production`.
- Workspace patterns with `**` work, where the gate skipped them.
- A commented-out line in `pnpm-workspace.yaml` is no longer read as a workspace pattern.
