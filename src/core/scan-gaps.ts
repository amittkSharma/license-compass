export interface ScanGap {
  /** `not-installed`: nowhere on disk. `not-scanned`: on disk, but missing from the scan result. */
  kind: 'not-installed' | 'not-scanned';
  /** `name` or `name@version` */
  what: string;
  /** `package.json` or `name@version` of the package that needs it */
  requiredBy: string;
  /** For `not-scanned`: the real folder the package is installed in (symlinks resolved) */
  dir?: string;
}

export class IncompleteScanError extends Error {
  readonly gaps: ScanGap[];

  /**
   * @param install the command that installs the project's dependencies (see `installCommand`)
   * @param written the report is written anyway (`allowIncomplete`): the message is then a warning
   */
  constructor(gaps: ScanGap[], { install = 'npm ci', written = false } = {}) {
    const section = (kind: ScanGap['kind'], title: string) => {
      const items = gaps.filter((g) => g.kind === kind);
      if (!items.length) return [];
      const shown = items.slice(0, 10).map((g) => `    - ${g.what} (required by ${g.requiredBy})`);
      const more =
        items.length > shown.length ? [`    ... and ${items.length - shown.length} more`] : [];
      return [`  ${title}:`, ...shown, ...more];
    };
    super(
      [
        written
          ? 'The scan is incomplete: the report is written anyway (--allowIncomplete), but it leaves out the dependencies below and whatever they need.'
          : 'The scan is incomplete, so a report would hide dependencies. Nothing was written.',
        ...section('not-installed', 'Not installed'),
        ...section('not-scanned', 'Installed, but the scanner did not read them'),
        `Install the dependencies first (\`${install}\`). If they are installed, they use a layout the scanner cannot read.`,
        ...(written ? [] : ['To write the report anyway, use --allowIncomplete.']),
      ].join('\n'),
    );
    this.name = 'IncompleteScanError';
    this.gaps = gaps;
  }
}
