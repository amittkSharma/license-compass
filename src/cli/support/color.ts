// A few SGR codes are not worth a dependency. Off when stdout is not a terminal or NO_COLOR is set
// (https://no-color.org).
let enabled = Boolean(process.stdout.isTTY) && process.env.NO_COLOR === undefined;

export function setColorEnabled(value: boolean): void {
  enabled = value;
}

export function isColorEnabled(): boolean {
  return enabled;
}

function wrap(code: number, text: string): string {
  return enabled ? `[${code}m${text}[0m` : text;
}

export const color = {
  bold: (text: string) => wrap(1, text),
  dim: (text: string) => wrap(2, text),
  red: (text: string) => wrap(31, text),
  green: (text: string) => wrap(32, text),
  yellow: (text: string) => wrap(33, text),
  blue: (text: string) => wrap(34, text),
  magenta: (text: string) => wrap(35, text),
  cyan: (text: string) => wrap(36, text),
  gray: (text: string) => wrap(90, text),
};

/** The same tier colours as the React `<LicenseBadge>`. */
export function colorForRisk(risk: string): (text: string) => string {
  switch (risk) {
    case 'permissive':
      return color.green;
    case 'weak-copyleft':
      return color.yellow;
    case 'copyleft':
      return color.red;
    case 'proprietary':
      return color.magenta;
    default:
      return color.gray;
  }
}
