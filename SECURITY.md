# Security policy

## Reporting a vulnerability

Please report it privately, through GitHub:
[**Report a vulnerability**](https://github.com/amittkSharma/license-compass/security/advisories/new).
Don't open a public issue for it.

Say what you found, how to reproduce it (a small project or file helps most), and which version you used.
You'll get an answer within 7 days. Once a fix is released, the advisory is published, with credit to you
unless you'd rather not.

## Supported versions

| Version | Security fixes |
|---|---|
| Latest release | Yes |
| Older releases | No: update to the latest |

## What counts

license-compass reads files that other people wrote: the `package.json` and license files of every
dependency, and SBOM files from suppliers. A report is welcome when one of those files can make it:

- print a CI logging command (`##vso[...]`, `::set-output`) or a terminal escape sequence;
- read or publish a file outside the project (through a license file that is a link, for example);
- change object prototypes, or run out of memory or stack on a crafted SBOM;
- run script in the HTML report or in the React viewer;
- change the result of a license check without the change showing in the reports.

license-compass makes no network requests. Its config files are JSON only, so they can't run code.
