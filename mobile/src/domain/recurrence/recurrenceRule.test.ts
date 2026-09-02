import { describe, expect, test } from 'vitest';
import { makeRange } from '../core/dates';
import {
  RecurrenceAnchor,
  RecurrenceFrequency,
  isValidRule,
  makeRecurrenceRule,
  nextOccurrence,
  occurrencesIn,
  ruleSummary,
} from './recurrenceRule';

/** Built from local components so the tests hold in any timezone. */
const at = (year: number, month: number, day: number) => new Date(year, month - 1, day);

describe('Recurrence', () => {
  test('daily rules step by their interval', () => {
    const rule = makeRecurrenceRule(RecurrenceFrequency.daily, { interval: 3 });
    const start = at(2026, 1, 1);
    expect(nextOccurrence(rule, start, start)).toEqual(at(2026, 1, 4));
  });

  test('weekly rules fire on the chosen weekdays', () => {
    // Monday and Thursday. 2026-01-01 is a Thursday.
    const rule = makeRecurrenceRule(RecurrenceFrequency.weekly, { weekdays: [1, 4] });
    const start = at(2026, 1, 1);
    const occurrences = occurrencesIn(rule, start, makeRange(at(2026, 1, 1), at(2026, 1, 15)));

    expect(occurrences).toEqual([
      at(2026, 1, 1),
      at(2026, 1, 5),
      at(2026, 1, 8),
      at(2026, 1, 12),
    ]);
  });

  test("weekly rules default to the start date's weekday", () => {
    const rule = makeRecurrenceRule(RecurrenceFrequency.weekly);
    const start = at(2026, 1, 1);
    expect(nextOccurrence(rule, start, start)).toEqual(at(2026, 1, 8));
  });

  test('every other week keeps its phase', () => {
    const rule = makeRecurrenceRule(RecurrenceFrequency.weekly, { interval: 2 });
    const start = at(2026, 1, 1);
    const first = nextOccurrence(rule, start, start);
    expect(first).toEqual(at(2026, 1, 15));
    expect(nextOccurrence(rule, start, first!)).toEqual(at(2026, 1, 29));
  });

  /** The classic month-length bug. */
  test('the 31st falls back to the last day of shorter months', () => {
    const rule = makeRecurrenceRule(RecurrenceFrequency.monthly, { dayOfMonth: 31 });
    const start = at(2026, 1, 31);
    const occurrences = occurrencesIn(rule, start, makeRange(at(2026, 2, 1), at(2026, 5, 1)));

    expect(occurrences).toEqual([at(2026, 2, 28), at(2026, 3, 31), at(2026, 4, 30)]);
  });

  test('yearly rules survive leap years', () => {
    const rule = makeRecurrenceRule(RecurrenceFrequency.yearly);
    const start = at(2024, 2, 29);
    expect(nextOccurrence(rule, start, at(2024, 3, 1))).toEqual(at(2025, 2, 28));
  });

  /**
   * The difference between "the 1st of the month" and "three days after I last
   * did it".
   */
  test('completion-anchored rules count from the completion', () => {
    const rule = makeRecurrenceRule(RecurrenceFrequency.daily, {
      interval: 3,
      anchor: RecurrenceAnchor.completion,
    });
    const next = nextOccurrence(rule, at(2026, 1, 1), at(2026, 1, 20), {
      completedAt: at(2026, 1, 18),
    });
    expect(next).toEqual(at(2026, 1, 21));
  });

  test('an end date stops the series', () => {
    const rule = makeRecurrenceRule(RecurrenceFrequency.daily, { endDate: at(2026, 1, 3) });
    const start = at(2026, 1, 1);
    expect(nextOccurrence(rule, start, at(2026, 1, 2))).toEqual(at(2026, 1, 3));
    expect(nextOccurrence(rule, start, at(2026, 1, 3))).toBeNull();
  });

  test('an occurrence limit stops the series', () => {
    const rule = makeRecurrenceRule(RecurrenceFrequency.daily, { occurrenceLimit: 3 });
    const occurrences = occurrencesIn(
      rule,
      at(2026, 1, 1),
      makeRange(at(2026, 1, 1), at(2026, 2, 1)),
    );
    expect(occurrences).toHaveLength(3);
  });

  test('an invalid rule produces nothing rather than crashing', () => {
    const clamped = makeRecurrenceRule(RecurrenceFrequency.daily, { interval: 0 });
    expect(clamped.interval).toBe(1);

    const broken = { ...makeRecurrenceRule(RecurrenceFrequency.daily), interval: 0 };
    expect(isValidRule(broken)).toBe(false);
    expect(nextOccurrence(broken, new Date(), new Date())).toBeNull();
  });

  test('a range request is capped', () => {
    const rule = makeRecurrenceRule(RecurrenceFrequency.daily);
    const occurrences = occurrencesIn(
      rule,
      at(2026, 1, 1),
      makeRange(at(2026, 1, 1), at(2027, 1, 1)),
      10,
    );
    expect(occurrences).toHaveLength(10);
  });

  test('rules describe themselves in plain language', () => {
    expect(ruleSummary(makeRecurrenceRule(RecurrenceFrequency.daily))).toBe('Every day');
    expect(ruleSummary(makeRecurrenceRule(RecurrenceFrequency.daily, { interval: 3 }))).toBe(
      'Every 3 days',
    );
    expect(ruleSummary(makeRecurrenceRule(RecurrenceFrequency.monthly))).toBe('Every month');
  });
});
