/**
 * The narrow database surface the app depends on.
 *
 * Two implementations sit behind it: `expo-sqlite` on the device, and Node's
 * built-in SQLite in tests. That is what lets the schema and every query be
 * exercised for real on CI instead of only being read.
 */
export type SqlParam = string | number | null;

export interface SqlDatabase {
  /** Runs one or more statements. Used for schema work. */
  execute(sql: string): Promise<void>;
  run(sql: string, params?: SqlParam[]): Promise<void>;
  all<T>(sql: string, params?: SqlParam[]): Promise<T[]>;
  get<T>(sql: string, params?: SqlParam[]): Promise<T | null>;
  /** Runs `work` in a transaction, rolling back if it throws. */
  transaction<T>(work: () => Promise<T>): Promise<T>;
}

/** Dates cross the boundary as epoch milliseconds: sortable and timezone-free. */
export function toMillis(date: Date | null | undefined): number | null {
  return date == null ? null : date.getTime();
}

export function fromMillis(value: number | null | undefined): Date | null {
  return value == null ? null : new Date(value);
}

export function requireDate(value: number | null | undefined): Date {
  return new Date(value ?? 0);
}

export function toBool(value: number | null | undefined): boolean {
  return value === 1;
}

export function fromBool(value: boolean): number {
  return value ? 1 : 0;
}
