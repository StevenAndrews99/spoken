import { describe, expect, test } from 'vitest';
import { SignalBand, bandForScore } from './band';
import { makeSignalScore } from './score';
import { TodaysSignalSelector, isOverCapacity, type SignalCandidate } from './todaysSignal';

let counter = 0;
function candidate(options: {
  score: number;
  projectId?: string;
  minutes?: number;
  dueToday?: boolean;
  blocked?: boolean;
  band?: SignalBand;
}): SignalCandidate {
  const { score, projectId = null, minutes = 30 } = options;
  return {
    id: `c${(counter += 1)}`,
    signal: makeSignalScore({ score, band: options.band ?? bandForScore(score) }),
    estimatedDuration: minutes * 60,
    projectId,
    isScheduledToday: false,
    isDueTodayOrOverdue: options.dueToday ?? false,
    isBlocked: options.blocked ?? false,
  };
}

describe("Today's Signal", () => {
  const selector = new TodaysSignalSelector();

  test('picks the strongest work, three to five items', () => {
    const candidates = Array.from({ length: 20 }, (_, i) => candidate({ score: (i + 1) * 4 }));
    const result = selector.select(candidates);
    expect(result.picks).toHaveLength(5);
    expect(result.picks[0].signal.score).toBe(80);
  });

  test('does not fill the whole list from one project', () => {
    const hot = 'hot';
    const other = 'other';
    const candidates = [
      ...Array.from({ length: 6 }, () => candidate({ score: 85, projectId: hot })),
      candidate({ score: 70, projectId: other }),
    ];
    const result = selector.select(candidates);
    expect(result.picks.some((p) => p.projectId === other)).toBe(true);
  });

  test('stops adding work once the day is full', () => {
    const candidates = Array.from({ length: 10 }, () => candidate({ score: 70, minutes: 60 }));
    const result = selector.select(candidates, 4 * 3600);
    expect(result.picks).toHaveLength(4);
    expect(isOverCapacity(result)).toBe(false);
  });

  /**
   * The floor of three wins over capacity, but the overflow is reported rather
   * than quietly hidden - the day really is too full.
   */
  test('a day that cannot hold even three items says so', () => {
    const candidates = Array.from({ length: 10 }, () => candidate({ score: 70, minutes: 90 }));
    const result = selector.select(candidates, 2 * 3600);
    expect(result.picks).toHaveLength(selector.minimumPicks);
    expect(isOverCapacity(result)).toBe(true);
  });

  test('work already due today still makes the list', () => {
    const commitment = candidate({ score: 45, minutes: 60, dueToday: true });
    const candidates = [
      ...Array.from({ length: 8 }, () => candidate({ score: 75, minutes: 120 })),
      commitment,
    ];
    const result = selector.select(candidates, 2 * 3600);
    expect(result.picks.some((p) => p.id === commitment.id)).toBe(true);
  });

  test('blocked and parked work is never proposed', () => {
    const result = selector.select([
      candidate({ score: 95, blocked: true }),
      candidate({ score: 90, band: SignalBand.someday }),
      candidate({ score: 50 }),
    ]);
    expect(result.picks).toHaveLength(1);
    expect(result.picks[0].signal.score).toBe(50);
  });

  test('nothing to do is handled cleanly', () => {
    const result = selector.select([]);
    expect(result.picks).toHaveLength(0);
    expect(result.totalEstimatedDuration).toBe(0);
    expect(isOverCapacity(result)).toBe(false);
  });

  test('fewer candidates than the minimum is fine', () => {
    const result = selector.select([candidate({ score: 60 })], 60);
    expect(result.picks).toHaveLength(1);
  });
});
