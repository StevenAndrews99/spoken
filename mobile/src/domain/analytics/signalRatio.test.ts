import { describe, expect, test } from 'vitest';
import { makeRange } from '../core/dates';
import { SignalBand } from '../signal/band';
import {
  EMPTY_SIGNAL_RATIO,
  ratioPercentage,
  ratioSummary,
  signalRatio,
  trendAverage,
  trendChange,
  type CompletedWork,
} from './signalRatio';

const now = new Date(1_770_000_000_000);
const days = (n: number) => new Date(now.getTime() + n * 86_400_000);
const week = makeRange(days(-7), days(1));

let counter = 0;
const work = (
  completedAt: Date,
  band: SignalBand,
  duration: number,
  isIntentionalTime = false,
): CompletedWork => ({
  id: `w${(counter += 1)}`,
  completedAt,
  band,
  duration,
  isIntentionalTime,
});

describe('Signal Ratio', () => {
  test('ratio is weighted by time, not by task count', () => {
    const ratio = signalRatio(
      [
        work(days(-1), SignalBand.high, 4 * 3600),
        work(days(-1), SignalBand.noise, 900),
        work(days(-2), SignalBand.noise, 900),
      ],
      week,
    );
    // Three tasks, two of them noise, but the meaningful one owned the day.
    expect(ratio.value ?? 0).toBeGreaterThan(0.85);
    expect(ratio.meaningfulCount).toBe(1);
    expect(ratio.totalCount).toBe(3);
  });

  /** A restful week must not read as a failed one. */
  test('intentional time is excluded rather than counted as noise', () => {
    const working = [work(days(-1), SignalBand.high, 3600)];
    const withRest = [...working, work(days(-2), SignalBand.noise, 6 * 3600, true)];

    expect(signalRatio(working, week).value).toBe(signalRatio(withRest, week).value);
    expect(signalRatio(withRest, week).intentionalDuration).toBe(6 * 3600);
  });

  test('nothing tracked yields no ratio rather than zero', () => {
    const ratio = signalRatio([], week);
    expect(ratio.value).toBeNull();
    expect(ratioPercentage(ratio)).toBeNull();
    expect(ratioSummary(ratio)).toBe('Nothing tracked yet this week.');
  });

  test('work outside the period is ignored', () => {
    const ratio = signalRatio(
      [work(days(-30), SignalBand.high, 3600), work(days(-1), SignalBand.noise, 3600)],
      week,
    );
    expect(ratio.value).toBe(0);
    expect(ratio.totalCount).toBe(1);
  });

  test('count basis is available when durations are meaningless', () => {
    const ratio = signalRatio(
      [work(days(-1), SignalBand.high, 4 * 3600), work(days(-1), SignalBand.noise, 900)],
      week,
      'count',
    );
    expect(ratio.value).toBe(0.5);
  });

  test('trend averages only the periods that have data', () => {
    const full = { ...EMPTY_SIGNAL_RATIO, value: 0.8 };
    const half = { ...EMPTY_SIGNAL_RATIO, value: 0.4 };
    const trend = { current: full, previous: half, recent: [full, half, EMPTY_SIGNAL_RATIO] };

    expect(trendAverage(trend)).toBe(0.6);
    expect(trendChange(trend)).toBe(0.4);
  });
});
