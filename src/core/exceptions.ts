import type { PolicyViolation } from './policy';

/** A package allowed to break the license policy, for a stated reason, and until a date if one is given. */
export interface LicenseException {
  /** `name`, `name@major` or `name@version`, as in `excludePackages` */
  package: string;
  /** Why the package is allowed; shown in the run summary */
  reason: string;
  /** The last day the exception applies, `YYYY-MM-DD` */
  expires?: string;
}

const KEYS = ['package', 'reason', 'expires'];

/** A real calendar day written `YYYY-MM-DD` (so `2027-02-30` is refused, not read as 2 March). */
const isDay = (value: unknown): value is string =>
  typeof value === 'string' &&
  /^\d{4}-\d{2}-\d{2}$/.test(value) &&
  !Number.isNaN(Date.parse(value)) &&
  new Date(value).toISOString().startsWith(value);

/**
 * Checks an `exceptions` list from a config file or a caller, and returns it trimmed. A reason is required:
 * an exception nobody can explain a year later is one nobody dares to remove.
 */
export function checkExceptions(value: unknown): LicenseException[] {
  if (!Array.isArray(value)) {
    throw new Error(
      '"exceptions" must be a list, such as [{ "package": "some-lib@2", "reason": "build tool only" }]',
    );
  }
  return value.map((item, i) => {
    const where = `exceptions[${i}]`;
    if (typeof item !== 'object' || item === null || Array.isArray(item)) {
      throw new Error(`${where} must be an object with "package" and "reason"`);
    }
    const unknown = Object.keys(item).find((key) => !KEYS.includes(key));
    if (unknown) {
      throw new Error(`${where}: unknown key "${unknown}". Known keys: ${KEYS.join(', ')}`);
    }
    const { package: name, reason, expires } = item as Record<string, unknown>;
    if (typeof name !== 'string' || !name.trim()) {
      throw new Error(
        `${where}: "package" must name a package, such as "some-lib" or "some-lib@2"`,
      );
    }
    if (typeof reason !== 'string' || !reason.trim()) {
      throw new Error(`${where} (${name}): "reason" is required: say why the package is allowed`);
    }
    if (expires !== undefined && !isDay(expires)) {
      throw new Error(`${where} (${name}): "expires" must be a date, such as "2027-06-30"`);
    }
    return {
      package: name.trim(),
      reason: reason.trim(),
      ...(expires !== undefined && { expires }),
    };
  });
}

/**
 * Whether an exception's `package` names the package with this report key (`name:version`, a scope's
 * slash made `-`). `some-lib@2` covers 2.x.y, not 20.0.0.
 */
function covers(pattern: string, key: string): boolean {
  const colon = key.lastIndexOf(':');
  const at = pattern.lastIndexOf('@');
  const name = at > 0 ? pattern.slice(0, at) : pattern;
  const version = at > 0 ? pattern.slice(at + 1) : '';
  const installed = key.slice(colon + 1);
  return (
    name.replace(/[\\/]/g, '-') === key.slice(0, colon) &&
    (!version || installed === version || installed.startsWith(`${version}.`))
  );
}

export interface ExceptionsApplied {
  /** What still breaks the policy: violations no exception covers, or only an expired one */
  violations: PolicyViolation[];
  /** The violations an exception allows, with that exception */
  excepted: { violation: PolicyViolation; exception: LicenseException }[];
  /** Exceptions that cover no violation: left behind by an upgrade, mistyped, or expired and unneeded */
  unused: LicenseException[];
}

/**
 * Takes out the violations an exception allows on `today` (`YYYY-MM-DD`; the expiry day itself still
 * counts). An expired exception allows nothing: its violation stays, naming the exception.
 */
export function applyExceptions(
  violations: PolicyViolation[],
  exceptions: LicenseException[],
  today: string,
): ExceptionsApplied {
  const used = new Set<LicenseException>();
  const applied: ExceptionsApplied = { violations: [], excepted: [], unused: [] };
  for (const violation of violations) {
    const matching = exceptions.filter((e) => covers(e.package, violation.package));
    for (const exception of matching) used.add(exception);
    const current = matching.find((e) => !e.expires || e.expires >= today);
    if (current) applied.excepted.push({ violation, exception: current });
    else if (matching.length) applied.violations.push({ ...violation, expired: matching[0] });
    else applied.violations.push(violation);
  }
  applied.unused = exceptions.filter((e) => !used.has(e));
  return applied;
}
