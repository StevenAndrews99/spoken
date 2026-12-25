import { describe, expect, test } from 'vitest';
import { addDays } from '../core/dates';
import { NO_STREAK, calculateStreak, makeDayRecord } from './streaks';

const today = new Date(1_770_000_000_000);
const day = (offset: number) => addDays(today, offset);

describe('Streaks', () => {
  test('consecutive productive days build a streak', () => {
    const records = Array.from({ length: 5 }, (_, i) => makeDayRecord(day(-i), true));
    expect(calculateStreak(records, today).current).toBe(5);
  });

  /** Rest must never cost the user their run. */
  test('a deliberate rest day protects the streak instead of breaking it', () => {
    const records = [
      makeDayRecord(day(0), true),
      makeDayRecord(day(-1), false, true),
      makeDayRecord(day(-2), true),
      makeDayRecord(day(-3), true),
    ];
    const streak = calculateStreak(records, today);
    expect(streak.current).toBe(3);
    expect(streak.protectedDays).toBe(1);
  });

  test('an empty day breaks the streak', () => {
    const records = [
      makeDayRecord(day(0), true),
      makeDayRecord(day(-1), false),
      makeDayRecord(day(-2), true),
    ];
    expect(calculateStreak(records, today).current).toBe(1);
  });

  test('a day still in progress does not break anything', () => {
    const records = [makeDayRecord(day(-1), true), makeDayRecord(day(-2), true)];
    expect(calculateStreak(records, today).current).toBe(2);
  });

  test('no history is not a streak', () => {
    expect(calculateStreak([], today)).toEqual(NO_STREAK);
  });

  test('best streak remembers a longer past run', () => {
    const records = [
      ...Array.from({ length: 7 }, (_, i) => makeDayRecord(day(-(10 + i)), true)),
      makeDayRecord(day(-9), false),
      makeDayRecord(day(0), true),
    ];
    const streak = calculateStreak(records, today);
    expect(streak.current).toBe(1);
    expect(streak.best).toBe(7);
  });
});
