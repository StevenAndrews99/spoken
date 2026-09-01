/**
 * A five-step priority scale shared by tasks, projects, goals and purchases.
 *
 * Priority is deliberately *not* the same thing as a signal score. Priority is
 * what the user declares; signal is what the engine calculates from priority
 * plus everything else it knows.
 *
 * Modelled as a const object rather than a TypeScript `enum` so it survives
 * type stripping and stays a plain value at runtime.
 */
export const Priority = {
  someday: 0,
  low: 1,
  normal: 2,
  high: 3,
  critical: 4,
} as const;

export type Priority = (typeof Priority)[keyof typeof Priority];

export const ALL_PRIORITIES: readonly Priority[] = [
  Priority.someday,
  Priority.low,
  Priority.normal,
  Priority.high,
  Priority.critical,
];

/** 0...1 representation used by the scoring engines. */
export function priorityNormalized(priority: Priority): number {
  switch (priority) {
    case Priority.someday:
      return 0;
    case Priority.low:
      return 0.25;
    case Priority.normal:
      return 0.5;
    case Priority.high:
      return 0.75;
    case Priority.critical:
      return 1;
  }
}

export function priorityTitle(priority: Priority): string {
  switch (priority) {
    case Priority.someday:
      return 'Someday';
    case Priority.low:
      return 'Low';
    case Priority.normal:
      return 'Normal';
    case Priority.high:
      return 'High';
    case Priority.critical:
      return 'Critical';
  }
}
