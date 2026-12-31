/** A user-facing failure, such as an unreadable input file or an invalid risk map. */
export class CliError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'CliError';
  }
}
