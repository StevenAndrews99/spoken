import { roundTo, unit } from '../core/math';
import { rangeContains, type DateRange } from '../core/dates';
import { SignalBand, bandIsMeaningful } from '../signal/band';

/** One completed piece of tracked work, as the analytics layer sees it. */
export interface CompletedWork {
  id: string;
  completedAt: Date;
  band: SignalBand;
  /** Seconds. Actual duration where tracked, estimate otherwise. */
  duration: number;
  /**
   * Rest, family time, recovery - time the user *meant* to spend this way.
   *
   * Intentional time is excluded from the ratio entirely. It is neither signal
   * nor noise, and a restful week must not read as a failed one.
   */
  isIntentionalTime: boolean;
}

export interface SignalRatio {
  /** 0...1, or null when nothing was tracked. */
  value: number | null;
  meaningfulDuration: number;
  totalDuration: number;
  intentionalDuration: number;
  meaningfulCount: number;
  totalCount: number;
}

export const EMPTY_SIGNAL_RATIO: SignalRatio = {
  value: null,
  meaningfulDuration: 0,
  totalDuration: 0,
  intentionalDuration: 0,
  meaningfulCount: 0,
  totalCount: 0,
};

export function ratioPercentage(ratio: SignalRatio): number | null {
  return ratio.value == null ? null : Math.round(ratio.value * 100);
}

/**
 * Plain-language reading. Directional, never presented as a score out of ten -
 * this is a compass, not a grade.
 */
export function ratioSummary(ratio: SignalRatio): string {
  const percentage = ratioPercentage(ratio);
  if (percentage == null) return 'Nothing tracked yet this week.';
  if (percentage >= 75) return 'Most of your effort went toward what matters.';
  if (percentage >= 50) return 'A solid share of your time landed on priority work.';
  if (percentage >= 25) return 'A lot of the week went to smaller things.';
  return "Little of this week's work connected to your priorities.";
}

export type RatioBasis = 'timeWeighted' | 'count';

/**
 * Computes the share of tracked effort that went to meaningful work.
 *
 * Time-weighted by default: spending four hours on one important thing should
 * read better than ticking off eight trivial ones, which a count-based ratio
 * gets backwards.
 */
export function signalRatio(
  work: CompletedWork[],
  range: DateRange,
  basis: RatioBasis = 'timeWeighted',
): SignalRatio {
  const inRange = work.filter((item) => rangeContains(range, item.completedAt));
  const tracked = inRange.filter((item) => !item.isIntentionalTime);
  const intentionalDuration = inRange
    .filter((item) => item.isIntentionalTime)
    .reduce((sum, item) => sum + item.duration, 0);

  const meaningful = tracked.filter((item) => bandIsMeaningful(item.band));
  const meaningfulDuration = meaningful.reduce((sum, item) => sum + item.duration, 0);
  const totalDuration = tracked.reduce((sum, item) => sum + item.duration, 0);

  let value: number | null;
  if (basis === 'timeWeighted') {
    value = totalDuration > 0 ? unit(meaningfulDuration / totalDuration) : null;
  } else {
    value = tracked.length > 0 ? unit(meaningful.length / tracked.length) : null;
  }

  return {
    value: value == null ? null : roundTo(value, 4),
    meaningfulDuration,
    totalDuration,
    intentionalDuration,
    meaningfulCount: meaningful.length,
    totalCount: tracked.length,
  };
}

/** Signal ratio across several consecutive periods, for the trend line. */
export interface SignalRatioTrend {
  current: SignalRatio;
  previous: SignalRatio;
  recent: SignalRatio[];
}

/** Mean of the periods that actually contain data. */
export function trendAverage(trend: SignalRatioTrend): number | null {
  const values = trend.recent
    .map((ratio) => ratio.value)
    .filter((value): value is number => value != null);
  if (values.length === 0) return null;
  return roundTo(values.reduce((a, b) => a + b, 0) / values.length, 4);
}

export function trendChange(trend: SignalRatioTrend): number | null {
  if (trend.current.value == null || trend.previous.value == null) return null;
  return roundTo(trend.current.value - trend.previous.value, 4);
}
