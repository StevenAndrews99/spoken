import { addDays, daysBetween, startOfDay } from '../core/dates';

/** What happened on a single day, from the streak's point of view. */
export interface DayRecord {
  date: Date;
  /** At least one piece of meaningful work was completed. */
  hadMeaningfulProgress: boolean;
  /** The user marked this as rest, family time, vacation or recovery. */
  wasIntentionalTime: boolean;
}

export function makeDayRecord(
  date: Date,
  hadMeaningfulProgress: boolean,
  wasIntentionalTime = false,
): DayRecord {
  return { date, hadMeaningfulProgress, wasIntentionalTime };
}

export interface Streak {
  /** Days of meaningful progress in the current run. */
  current: number;
  best: number;
  /** Rest days inside the current run. Shown so the streak reads as honest. */
  protectedDays: number;
}

export const NO_STREAK: Streak = { current: 0, best: 0, protectedDays: 0 };

/**
 * Counts consecutive days of meaningful progress.
 *
 * The rule that matters: a deliberate rest day *protects* a streak rather than
 * breaking it. It does not extend the count either - the number stays honest -
 * but taking a Sunday off must never cost the user their run.
 */
export function calculateStreak(records: DayRecord[], asOf: Date): Streak {
  if (records.length === 0) return NO_STREAK;

  const byDay = new Map<number, DayRecord>();
  for (const record of records) {
    const day = startOfDay(record.date);
    const key = day.getTime();
    const existing = byDay.get(key);
    byDay.set(key, {
      date: day,
      hadMeaningfulProgress:
        (existing?.hadMeaningfulProgress ?? false) || record.hadMeaningfulProgress,
      wasIntentionalTime:
        (existing?.wasIntentionalTime ?? false) || record.wasIntentionalTime,
    });
  }

  const today = startOfDay(asOf);
  let cursor = today;
  let current = 0;
  let protectedDays = 0;

  // A day that has not finished yet cannot break anything, so an empty today
  // is skipped rather than counted as a miss.
  const todayRecord = byDay.get(today.getTime());
  if (!todayRecord?.hadMeaningfulProgress && !todayRecord?.wasIntentionalTime) {
    cursor = addDays(cursor, -1);
  }

  for (;;) {
    const record = byDay.get(cursor.getTime());
    if (!record) break;
    if (record.hadMeaningfulProgress) {
      current += 1;
    } else if (record.wasIntentionalTime) {
      protectedDays += 1;
    } else {
      break;
    }
    cursor = addDays(cursor, -1);
  }

  return { current, best: Math.max(current, longestRun(byDay)), protectedDays };
}

/** Longest historical run, applying the same rest-protects-the-run rule. */
function longestRun(byDay: Map<number, DayRecord>): number {
  const days = [...byDay.keys()].sort((a, b) => a - b);
  let best = 0;
  let run = 0;
  let previous: Date | null = null;

  for (const key of days) {
    const record = byDay.get(key);
    if (!record) continue;
    const day = new Date(key);
    const isConsecutive = previous != null && daysBetween(previous, day) === 1;
    if (!isConsecutive) run = 0;

    if (record.hadMeaningfulProgress) {
      run += 1;
      best = Math.max(best, run);
    } else if (!record.wasIntentionalTime) {
      run = 0;
    }
    previous = day;
  }
  return best;
}
