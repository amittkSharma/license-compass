# license-compass

License compliance for Node projects: scan your dependencies, enforce a license policy in CI, write the
third-party notices you ship, and read SBOMs.

> **Status: under construction.** Nothing is published yet. `license-compass` brings together
> [npm-license-tracker](https://github.com/amittkSharma/npm-license-tracker),
> [license-compliance-gate](https://github.com/amittkSharma/license-compliance-gate) and
> [foss-notices-viewer](https://github.com/amittkSharma/foss-notices-viewer). Until its first release,
> use those packages.

## Exit codes

| Code | Meaning |
|---|---|
| 0 | Done; no license rule was broken |
| 1 | A `--failOn` / `--onlyAllow` rule was broken (the reports are still written) |
| 2 | The scan is incomplete: a dependency isn't installed, or couldn't be read. Nothing was written |
| 3 | Bad usage, config or input, or the output couldn't be written |

With several projects (`license-compass apps/web apps/api`), every project is scanned and the exit code is
the most serious of their results. npm-license-tracker used 1 for all failures.

## License

[MIT](LICENSE)
