import { describe, expect, test } from 'vitest';
import { Priority } from '../core/priority';
import { MomentumEngine } from './engine';
import { MomentumState, makeMomentumInput, momentumTrend, type MomentumEvent } from './momentum';

const now = new Date(1_770_000_000_000);
const days = (n: number) => new Date(now.getTime() + n * 86_400_000);

const completed = (date: Date, signalScore: number): MomentumEvent => ({
  date,
  kind: { type: 'taskCompleted', signalScore },
});
const milestone = (date: Date, importance: Priority): MomentumEvent => ({
  date,
  kind: { type: 'milestoneReached', importance },
});

describe('Momentum Engine', () => {
  const engine = new MomentumEngine();

  /** The rule that stops momentum from being a task counter. */
  test('fifteen trivial completions do not outweigh one milestone', () => {
    const chores = makeMomentumInput(
      Array.from({ length: 15 }, (_, i) => completed(days(-i * 0.01), 20)),
    );
    const one = makeMomentumInput([milestone(now, Priority.normal)]);

    expect(engine.evaluate(one, now).score).toBeGreaterThan(engine.evaluate(chores, now).score);
  });

  test('high-signal completions move momentum more than low-signal ones', () => {
    const low = makeMomentumInput(Array.from({ length: 5 }, (_, i) => completed(days(-i), 15)));
    const high = makeMomentumInput(Array.from({ length: 5 }, (_, i) => completed(days(-i), 90)));

    expect(engine.evaluate(high, now).score).toBeGreaterThan(engine.evaluate(low, now).score);
  });

  test('no activity at all reads as dormant', () => {
    const result = engine.evaluate(makeMomentumInput([]), now);
    expect(result.state).toBe(MomentumState.dormant);
    expect(result.score).toBe(0);
    expect(result.daysSinceLastActivity).toBeNull();
  });

  test('old activity and nothing since reads as dormant', () => {
    const result = engine.evaluate(
      makeMomentumInput([milestone(days(-40), Priority.critical)]),
      now,
    );
    expect(result.state).toBe(MomentumState.dormant);
    expect(result.daysSinceLastActivity).toBe(40);
  });

  test('a quiet week after a busy one reads as stalling', () => {
    const events = [
      ...Array.from({ length: 8 }, (_, i) => completed(days(-16 - i), 80)),
      completed(days(-3), 20),
    ];
    const result = engine.evaluate(makeMomentumInput(events), now);

    expect(result.state).toBe(MomentumState.stalling);
    expect(momentumTrend(result)).toBeLessThan(0);
  });

  test('building activity reads as accelerating', () => {
    const events = [
      completed(days(-20), 30),
      ...Array.from({ length: 6 }, (_, i) => completed(days(-i), 85)),
      milestone(days(-1), Priority.high),
    ];
    const result = engine.evaluate(makeMomentumInput(events), now);

    expect(result.state).toBe(MomentumState.accelerating);
    expect(momentumTrend(result)).toBeGreaterThan(0);
  });

  test('recent work counts for more than old work', () => {
    const recent = makeMomentumInput([completed(days(-1), 80)]);
    const old = makeMomentumInput([completed(days(-12), 80)]);
    expect(engine.evaluate(recent, now).score).toBeGreaterThan(engine.evaluate(old, now).score);
  });

  test('untouched high-signal work drags momentum down', () => {
    const events = Array.from({ length: 4 }, (_, i) => completed(days(-i), 70));
    const clean = engine.evaluate(makeMomentumInput(events), now);
    const stalled = engine.evaluate(makeMomentumInput(events, { stalledTaskCount: 5 }), now);
    expect(stalled.score).toBeLessThan(clean.score);
  });

  test('KPI movement counts as progress on its own', () => {
    const input = makeMomentumInput([
      { date: days(-1), kind: { type: 'kpiProgressed', normalizedDelta: 0.5 } },
    ]);
    expect(engine.evaluate(input, now).score).toBeGreaterThan(0);
  });

  test('scores stay inside 0...100', () => {
    const flood = makeMomentumInput(
      Array.from({ length: 200 }, (_, i) => milestone(days(-i * 0.05), Priority.critical)),
    );
    const result = engine.evaluate(flood, now);
    expect(result.score).toBeLessThanOrEqual(100);
    expect(result.score).toBeGreaterThanOrEqual(0);
  });
});
