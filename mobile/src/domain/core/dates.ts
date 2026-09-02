/**
 * Local-time date arithmetic.
 *
 * Everything here works in the device's local calendar, because a user's "day"
 * and "week" are local concepts. Operations go through `Date`'s local getters
 * and setters rather than millisecond arithmetic, so month lengths, leap years
 * and daylight-saving transitions fall out correctly.
 */

export const MS_PER_DAY = 86_400_000;

export function startOfDay(date: Date): Date {
  const result = new Date(date.getTime());
  result.setHours(0, 0, 0, 0);
  return result;
}

export function endOfDay(date: Date): Date {
  return addDays(startOfDay(date), 1);
}

/** Adds days by calendar, so a DST boundary does not shift the clock time. */
export function addDays(date: Date, days: number): Date {
  const result = new Date(date.getTime());
  result.setDate(result.getDate() + days);
  return result;
}

export function addMonths(date: Date, months: number): Date {
  const result = new Date(date.getTime());
  const day = result.getDate();
  result.setDate(1);
  result.setMonth(result.getMonth() + months);
  // Clamp to the last day when the target month is shorter, so 31 January
  // plus one month is 28 February rather than 3 March.
  result.setDate(Math.min(day, daysInMonth(result.getFullYear(), result.getMonth())));
  return result;
}

export function addYears(date: Date, years: number): Date {
  const result = new Date(date.getTime());
  const month = result.getMonth();
  const day = result.getDate();
  result.setDate(1);
  result.setFullYear(result.getFullYear() + years);
  result.setMonth(month);
  result.setDate(Math.min(day, daysInMonth(result.getFullYear(), month)));
  return result;
}

export function daysInMonth(year: number, monthIndex: number): number {
  return new Date(year, monthIndex + 1, 0).getDate();
}

export function isSameDay(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

/** Whole days between two dates, counted by calendar day rather than by hours. */
export function daysBetween(from: Date, to: Date): number {
  const a = startOfDay(from).getTime();
  const b = startOfDay(to).getTime();
  return Math.round((b - a) / MS_PER_DAY);
}

/** A half-open interval. */
export interface DateRange {
  start: Date;
  end: Date;
}

export function makeRange(start: Date, end: Date): DateRange {
  return { start, end };
}

export function rangeContains(range: DateRange, date: Date): boolean {
  const time = date.getTime();
  return time >= range.start.getTime() && time < range.end.getTime();
}

export function rangeDuration(range: DateRange): number {
  return Math.max(0, (range.end.getTime() - range.start.getTime()) / 1000);
}

/** `weekStartsOn`: 0 = Sunday, 1 = Monday, matching `Date.getDay()`. */
export function startOfWeek(date: Date, weekStartsOn = 1): Date {
  const result = startOfDay(date);
  const shift = (result.getDay() - weekStartsOn + 7) % 7;
  return addDays(result, -shift);
}

export function weekContaining(date: Date, weekStartsOn = 1): DateRange {
  const start = startOfWeek(date, weekStartsOn);
  return { start, end: addDays(start, 7) };
}

export function previousWeek(date: Date, weekStartsOn = 1): DateRange {
  const start = addDays(startOfWeek(date, weekStartsOn), -7);
  return { start, end: addDays(start, 7) };
}

/** The last `count` weeks, oldest first, including the one containing `date`. */
export function recentWeeks(count: number, date: Date, weekStartsOn = 1): DateRange[] {
  if (count <= 0) return [];
  const current = startOfWeek(date, weekStartsOn);
  const weeks: DateRange[] = [];
  for (let offset = count - 1; offset >= 0; offset -= 1) {
    const start = addDays(current, -offset * 7);
    weeks.push({ start, end: addDays(start, 7) });
  }
  return weeks;
}

export function monthContaining(date: Date): DateRange {
  const start = new Date(date.getFullYear(), date.getMonth(), 1);
  return { start, end: new Date(date.getFullYear(), date.getMonth() + 1, 1) };
}

export function todayRange(now: Date = new Date()): DateRange {
  return { start: startOfDay(now), end: endOfDay(now) };
}

/** Every day start inside a range, capped so a UI can never ask for a runaway list. */
export function daysIn(range: DateRange, limit = 400): Date[] {
  const days: Date[] = [];
  let cursor = startOfDay(range.start);
  while (cursor.getTime() < range.end.getTime() && days.length < limit) {
    days.push(cursor);
    cursor = addDays(cursor, 1);
  }
  return days;
}

/** The working window for a day, from the user's start and end hour. */
export function workingWindow(
  date: Date,
  startHour: number,
  endHour: number,
): DateRange | null {
  if (endHour <= startHour) return null;
  const day = startOfDay(date);
  const start = new Date(day.getTime());
  start.setHours(startHour, 0, 0, 0);
  const end = new Date(day.getTime());
  end.setHours(endHour, 0, 0, 0);
  return { start, end };
}
