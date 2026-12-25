import {
  addDays,
  addMonths,
  addYears,
  daysBetween,
  daysInMonth,
  startOfDay,
  startOfWeek,
  type DateRange,
} from '../core/dates';

export const RecurrenceFrequency = {
  daily: 0,
  weekly: 1,
  monthly: 2,
  yearly: 3,
} as const;

export type RecurrenceFrequency =
  (typeof RecurrenceFrequency)[keyof typeof RecurrenceFrequency];

export function frequencyTitle(frequency: RecurrenceFrequency): string {
  switch (frequency) {
    case RecurrenceFrequency.daily:
      return 'Daily';
    case RecurrenceFrequency.weekly:
      return 'Weekly';
    case RecurrenceFrequency.monthly:
      return 'Monthly';
    case RecurrenceFrequency.yearly:
      return 'Yearly';
  }
}

/** How a repeating task schedules its next occurrence. */
export const RecurrenceAnchor = {
  /** Fixed schedule: the 1st of every month, whether or not you did it. */
  schedule: 0,
  /**
   * Relative to completion: three days after you last watered the plants. The
   * right model for habits, and the wrong one for rent.
   */
  completion: 1,
} as const;

export type RecurrenceAnchor = (typeof RecurrenceAnchor)[keyof typeof RecurrenceAnchor];

/**
 * A repeat rule, deliberately smaller than the full iCalendar spec.
 * Everything here is expressible in one sentence a person would actually say.
 */
export interface RecurrenceRule {
  frequency: RecurrenceFrequency;
  /** Every N days/weeks/months/years. At least 1. */
  interval: number;
  /**
   * For weekly rules: which weekdays, using `Date.getDay()` (0 = Sunday).
   * Empty means "the same weekday as the start date".
   */
  weekdays: number[];
  /**
   * For monthly rules: which day of the month. Clamped to the last day for
   * short months, so "the 31st" still fires in February.
   */
  dayOfMonth?: number | null;
  anchor: RecurrenceAnchor;
  endDate?: Date | null;
  occurrenceLimit?: number | null;
}

export function makeRecurrenceRule(
  frequency: RecurrenceFrequency,
  overrides: Partial<Omit<RecurrenceRule, 'frequency'>> = {},
): RecurrenceRule {
  const raw = {
    frequency,
    interval: 1,
    weekdays: [] as number[],
    dayOfMonth: null,
    anchor: RecurrenceAnchor.schedule,
    endDate: null,
    occurrenceLimit: null,
    ...overrides,
  };
  return {
    ...raw,
    interval: Math.max(1, Math.trunc(raw.interval)),
    weekdays: raw.weekdays.filter((day) => day >= 0 && day <= 6),
    dayOfMonth:
      raw.dayOfMonth == null ? null : Math.min(31, Math.max(1, Math.trunc(raw.dayOfMonth))),
  };
}

export function isValidRule(rule: RecurrenceRule): boolean {
  if (rule.interval < 1) return false;
  if (rule.weekdays.some((day) => day < 0 || day > 6)) return false;
  if (rule.occurrenceLimit != null && rule.occurrenceLimit < 1) return false;
  return true;
}

const WEEKDAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/** Localised short weekday name, for rules and reminder pickers. */
export function weekdayName(weekday: number): string | null {
  if (weekday < 0 || weekday > 6) return null;
  return WEEKDAY_NAMES[weekday];
}

export function ruleSummary(rule: RecurrenceRule): string {
  const every = rule.interval === 1 ? '' : ` ${rule.interval}`;
  switch (rule.frequency) {
    case RecurrenceFrequency.daily:
      return rule.interval === 1 ? 'Every day' : `Every${every} days`;
    case RecurrenceFrequency.weekly: {
      if (rule.weekdays.length === 0) {
        return rule.interval === 1 ? 'Every week' : `Every${every} weeks`;
      }
      const names = [...rule.weekdays]
        .sort((a, b) => a - b)
        .map(weekdayName)
        .filter((name): name is string => name != null)
        .join(', ');
      return rule.interval === 1 ? `Every ${names}` : `Every${every} weeks on ${names}`;
    }
    case RecurrenceFrequency.monthly:
      return rule.interval === 1 ? 'Every month' : `Every${every} months`;
    case RecurrenceFrequency.yearly:
      return rule.interval === 1 ? 'Every year' : `Every${every} years`;
  }
}

/** Safety bound so a malformed rule cannot spin forever. */
const SEARCH_LIMIT_DAYS = 366 * 5;

/**
 * The next occurrence strictly after `after`.
 *
 * Implemented by walking forward a day at a time and asking "does this date
 * match?". Slower than closed-form date arithmetic and far harder to get
 * wrong - month lengths, leap years and DST all fall out of the calendar.
 */
export function nextOccurrence(
  rule: RecurrenceRule,
  start: Date,
  after: Date,
  options: { completedAt?: Date | null; occurrencesSoFar?: number } = {},
): Date | null {
  if (!isValidRule(rule)) return null;

  const occurrencesSoFar = options.occurrencesSoFar ?? 0;
  if (rule.occurrenceLimit != null && occurrencesSoFar >= rule.occurrenceLimit) return null;

  // A completion-anchored rule simply counts forward from the last time the
  // user actually did the thing.
  if (rule.anchor === RecurrenceAnchor.completion) {
    const from = startOfDay(options.completedAt ?? after);
    const next = advance(from, rule);
    return withinBounds(next, rule) ? next : null;
  }

  const anchor = startOfDay(start);
  let cursor = startOfDay(after);

  for (let step = 0; step < SEARCH_LIMIT_DAYS; step += 1) {
    cursor = addDays(cursor, 1);
    if (matches(cursor, rule, anchor)) {
      return withinBounds(cursor, rule) ? cursor : null;
    }
    if (rule.endDate != null && cursor.getTime() > startOfDay(rule.endDate).getTime()) {
      return null;
    }
  }
  return null;
}

/**
 * All occurrences inside a range, capped so a UI can never ask for a runaway
 * list.
 */
export function occurrencesIn(
  rule: RecurrenceRule,
  start: Date,
  range: DateRange,
  limit = 200,
): Date[] {
  if (!isValidRule(rule) || limit <= 0) return [];

  const results: Date[] = [];
  let cursor = new Date(range.start.getTime() - 1);

  while (results.length < limit) {
    const next = nextOccurrence(rule, start, cursor, { occurrencesSoFar: results.length });
    if (next == null) break;
    if (next.getTime() >= range.end.getTime()) break;
    if (next.getTime() >= range.start.getTime()) results.push(next);
    cursor = next;
  }
  return results;
}

function advance(date: Date, rule: RecurrenceRule): Date {
  switch (rule.frequency) {
    case RecurrenceFrequency.daily:
      return addDays(date, rule.interval);
    case RecurrenceFrequency.weekly:
      return addDays(date, rule.interval * 7);
    case RecurrenceFrequency.monthly:
      return addMonths(date, rule.interval);
    case RecurrenceFrequency.yearly:
      return addYears(date, rule.interval);
  }
}

function withinBounds(date: Date, rule: RecurrenceRule): boolean {
  if (rule.endDate == null) return true;
  return date.getTime() <= startOfDay(rule.endDate).getTime();
}

function matches(date: Date, rule: RecurrenceRule, anchor: Date): boolean {
  switch (rule.frequency) {
    case RecurrenceFrequency.daily: {
      const days = daysBetween(anchor, date);
      return days >= 0 && days % rule.interval === 0;
    }

    case RecurrenceFrequency.weekly: {
      const wanted = rule.weekdays.length > 0 ? rule.weekdays : [anchor.getDay()];
      if (!wanted.includes(date.getDay())) return false;
      if (rule.interval === 1) return date.getTime() >= anchor.getTime();
      // Compare week starts so the interval phase is stable regardless of
      // which weekday within the week is being tested.
      const weeks = Math.round(
        daysBetween(startOfWeek(anchor, 0), startOfWeek(date, 0)) / 7,
      );
      return weeks >= 0 && weeks % rule.interval === 0;
    }

    case RecurrenceFrequency.monthly: {
      const wantedDay = rule.dayOfMonth ?? anchor.getDate();
      // "The 31st" means the last day in a month that has no 31st.
      const effectiveDay = Math.min(
        wantedDay,
        daysInMonth(date.getFullYear(), date.getMonth()),
      );
      if (date.getDate() !== effectiveDay) return false;
      const months =
        (date.getFullYear() - anchor.getFullYear()) * 12 +
        (date.getMonth() - anchor.getMonth());
      return months >= 0 && months % rule.interval === 0;
    }

    case RecurrenceFrequency.yearly: {
      if (date.getMonth() !== anchor.getMonth()) return false;
      // 29 February falls back to the 28th in common years.
      const effectiveDay = Math.min(
        anchor.getDate(),
        daysInMonth(date.getFullYear(), date.getMonth()),
      );
      if (date.getDate() !== effectiveDay) return false;
      const years = date.getFullYear() - anchor.getFullYear();
      return years >= 0 && years % rule.interval === 0;
    }
  }
}
