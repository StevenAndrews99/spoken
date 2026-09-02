import { roundTo } from '../core/math';

/**
 * A block of time that is already spoken for - a calendar event, or a focus
 * block the user has already committed to.
 */
export interface BusyBlock {
  start: Date;
  end: Date;
  /**
   * Rest, family time and recovery are commitments too. They reduce the hours
   * available for tasks, and that is correct, not a problem to solve.
   */
  isIntentionalTime: boolean;
}

export function makeBusyBlock(start: Date, end: Date, isIntentionalTime = false): BusyBlock {
  return { start, end, isIntentionalTime };
}

/** The hours a user is willing to give to planned work on a given day. */
export interface WorkingWindow {
  start: Date;
  end: Date;
}

function windowDuration(window: WorkingWindow): number {
  return Math.max(0, (window.end.getTime() - window.start.getTime()) / 1000);
}

/** What the user has planned versus what the day or week can actually hold. */
export interface CapacityReport {
  /** All durations in seconds. */
  plannedDuration: number;
  committedDuration: number;
  availableDuration: number;
  windowDuration: number;
}

export function overcommitment(report: CapacityReport): number {
  return report.plannedDuration - report.availableDuration;
}

export function isOvercommitted(report: CapacityReport): boolean {
  return overcommitment(report) > 0;
}

/** 0...Infinity. Above 1 means more planned than the time allows. */
export function capacityLoad(report: CapacityReport): number {
  if (report.availableDuration <= 0) {
    return report.plannedDuration > 0 ? Number.POSITIVE_INFINITY : 0;
  }
  return roundTo(report.plannedDuration / report.availableDuration, 3);
}

/** "45m", "1h 30m", "2h". */
export function formatHours(seconds: number): string {
  const totalMinutes = Math.round(seconds / 60);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (hours === 0) return `${minutes}m`;
  if (minutes === 0) return `${hours}h`;
  return `${hours}h ${minutes}m`;
}

/** The observation about an over-full day, in the product's voice. */
export function capacitySummary(report: CapacityReport): string {
  if (report.plannedDuration <= 0) return 'Nothing planned yet.';
  if (report.availableDuration <= 0) return 'Your calendar is already full.';
  if (isOvercommitted(report)) {
    return `You've planned ${formatHours(report.plannedDuration)} of work but only have ${formatHours(report.availableDuration)} free.`;
  }
  return `${formatHours(report.plannedDuration)} planned, ${formatHours(report.availableDuration)} free.`;
}

/**
 * Works out how much room is genuinely left in a day or a week.
 *
 * This is what lets the app say "you've planned 21 hours but only have 13 free"
 * *before* the user commits to an impossible week, rather than pointing it out
 * in the review afterwards.
 */
export function capacityReport(
  plannedDurations: number[],
  busy: BusyBlock[],
  windows: WorkingWindow[],
): CapacityReport {
  const plannedDuration = plannedDurations.reduce(
    (sum, duration) => sum + Math.max(0, duration),
    0,
  );
  const totalWindow = windows.reduce((sum, window) => sum + windowDuration(window), 0);
  const committedDuration = windows.reduce(
    (sum, window) => sum + overlapWithin(busy, window),
    0,
  );

  return {
    plannedDuration,
    committedDuration,
    availableDuration: Math.max(0, totalWindow - committedDuration),
    windowDuration: totalWindow,
  };
}

/**
 * Total busy time inside a window, merging overlapping blocks so a
 * double-booked hour is only subtracted once.
 */
function overlapWithin(busy: BusyBlock[], window: WorkingWindow): number {
  const clipped = busy
    .map((block) => ({
      start: Math.max(block.start.getTime(), window.start.getTime()),
      end: Math.min(block.end.getTime(), window.end.getTime()),
    }))
    .filter((block) => block.end > block.start)
    .sort((a, b) => a.start - b.start);

  let total = 0;
  let currentStart: number | null = null;
  let currentEnd: number | null = null;

  for (const block of clipped) {
    if (currentStart == null || currentEnd == null) {
      currentStart = block.start;
      currentEnd = block.end;
      continue;
    }
    if (block.start <= currentEnd) {
      currentEnd = Math.max(currentEnd, block.end);
    } else {
      total += currentEnd - currentStart;
      currentStart = block.start;
      currentEnd = block.end;
    }
  }
  if (currentStart != null && currentEnd != null) total += currentEnd - currentStart;

  return total / 1000;
}
