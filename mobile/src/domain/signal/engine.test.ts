import { describe, expect, test } from 'vitest';
import { Priority, ALL_PRIORITIES } from '../core/priority';
import { SignalBand, bandForScore, bandScoreRange } from './band';
import { SignalEngine } from './engine';
import { makeGoalContext, makeProjectContext, makeSignalInput } from './input';
import { explainScore, topDrivers } from './score';
import { SIGNAL_FACTORS } from './weights';

const now = new Date(1_770_000_000_000);
const days = (n: number) => new Date(now.getTime() + n * 86_400_000);

describe('Signal Engine', () => {
  const engine = new SignalEngine();

  /** The product's headline rule: urgency alone must not win. */
  test('a trivial task due today does not outrank important strategic work', () => {
    const trivial = engine.score(
      makeSignalInput({
        importance: Priority.low,
        dueDate: now,
        estimatedDuration: 15 * 60,
      }),
      now,
    );
    const strategic = engine.score(
      makeSignalInput({
        importance: Priority.critical,
        dueDate: days(21),
        estimatedDuration: 90 * 60,
        unlocksCount: 2,
        project: makeProjectContext(Priority.critical),
        goal: makeGoalContext(Priority.high),
      }),
      now,
    );

    expect(strategic.score).toBeGreaterThan(trivial.score);
    expect(strategic.band).toBeGreaterThanOrEqual(SignalBand.high);
    expect(trivial.band).toBeLessThanOrEqual(SignalBand.low);
  });

  test('scores stay inside 0...100', () => {
    const maximal = engine.score(
      makeSignalInput({
        importance: Priority.critical,
        dueDate: days(-5),
        estimatedDuration: 5 * 60,
        unlocksCount: 20,
        othersAreWaiting: true,
        postponementCount: 12,
        project: makeProjectContext(Priority.critical, { targetDate: days(1) }),
        goal: makeGoalContext(Priority.critical, { targetDate: days(1), progress: 0.9 }),
      }),
      now,
    );
    const minimal = engine.score(
      makeSignalInput({ importance: Priority.someday, estimatedDuration: 8 * 3600 }),
      now,
    );

    expect(maximal.score).toBeLessThanOrEqual(100);
    expect(minimal.score).toBeGreaterThanOrEqual(0);
    expect(maximal.band).toBe(SignalBand.critical);
  });

  test('raising importance never lowers the score', () => {
    let previous = -1;
    for (const importance of ALL_PRIORITIES) {
      const { score } = engine.score(makeSignalInput({ importance, dueDate: days(3) }), now);
      expect(score).toBeGreaterThanOrEqual(previous);
      previous = score;
    }
  });

  test('closer deadlines score higher, all else equal', () => {
    let previous = -1;
    for (const offset of [60, 30, 14, 7, 3, 1, 0, -2]) {
      const { score } = engine.score(
        makeSignalInput({ importance: Priority.high, dueDate: days(offset) }),
        now,
      );
      expect(score).toBeGreaterThanOrEqual(previous);
      previous = score;
    }
  });

  test('blocked work is damped but not erased', () => {
    const base = makeSignalInput({
      importance: Priority.critical,
      dueDate: days(2),
      project: makeProjectContext(Priority.critical),
    });
    const open = engine.score(base, now);
    const held = engine.score({ ...base, isBlocked: true }, now);

    expect(held.score).toBeLessThan(open.score);
    expect(held.score).toBeGreaterThan(0);
    expect(held.isBlocked).toBe(true);
    expect(explainScore(held)).toBe('Waiting on something else first.');
  });

  test('work that unblocks other work scores higher', () => {
    const alone = makeSignalInput({ importance: Priority.normal, dueDate: days(10) });
    expect(engine.score({ ...alone, unlocksCount: 3 }, now).score).toBeGreaterThan(
      engine.score(alone, now).score,
    );
  });

  test('repeatedly postponed work resurfaces', () => {
    const fresh = makeSignalInput({ importance: Priority.high, dueDate: days(5) });
    expect(engine.score({ ...fresh, postponementCount: 4 }, now).score).toBeGreaterThan(
      engine.score(fresh, now).score,
    );
  });

  test('unlinked work sits at a neutral baseline, not at the bottom', () => {
    const unlinked = makeSignalInput({ importance: Priority.high, dueDate: days(2) });
    expect(engine.score(unlinked, now).band).toBeGreaterThanOrEqual(SignalBand.signal);
  });

  test('a user override wins and is reported as an override', () => {
    const result = engine.score(
      makeSignalInput({
        importance: Priority.critical,
        dueDate: days(-1),
        project: makeProjectContext(Priority.critical),
        manualBand: SignalBand.low,
      }),
      now,
    );
    const range = bandScoreRange(SignalBand.low);

    expect(result.band).toBe(SignalBand.low);
    expect(result.isOverridden).toBe(true);
    expect(result.score).toBeGreaterThanOrEqual(range.min);
    expect(result.score).toBeLessThanOrEqual(range.max);
    expect(explainScore(result)).toBe('You set this one yourself.');
  });

  test('someday work is always presented as Someday', () => {
    const result = engine.score(
      makeSignalInput({ importance: Priority.critical, dueDate: days(1), isSomeday: true }),
      now,
    );
    expect(result.band).toBe(SignalBand.someday);
    expect(result.score).toBeLessThanOrEqual(25);
  });

  test('a soft deadline presses less than a hard one', () => {
    const hard = makeSignalInput({ importance: Priority.high, dueDate: days(1) });
    expect(engine.score({ ...hard, isHardDeadline: false }, now).score).toBeLessThan(
      engine.score(hard, now).score,
    );
  });

  test('an imminent project deadline lifts its undated tasks', () => {
    const undated = makeSignalInput({
      importance: Priority.high,
      project: makeProjectContext(Priority.high),
    });
    const dueSoon = makeSignalInput({
      importance: Priority.high,
      project: makeProjectContext(Priority.high, { targetDate: days(2) }),
    });
    expect(engine.score(dueSoon, now).score).toBeGreaterThan(engine.score(undated, now).score);
  });

  test('every score explains itself', () => {
    const result = engine.score(
      makeSignalInput({
        importance: Priority.critical,
        dueDate: days(1),
        unlocksCount: 2,
        project: makeProjectContext(Priority.critical),
      }),
      now,
    );
    expect(result.contributions).toHaveLength(SIGNAL_FACTORS.length);
    expect(topDrivers(result).length).toBeGreaterThan(0);
    expect(explainScore(result).startsWith('Because ')).toBe(true);
  });

  test('band boundaries map to the documented thresholds', () => {
    expect(bandForScore(100)).toBe(SignalBand.critical);
    expect(bandForScore(80)).toBe(SignalBand.critical);
    expect(bandForScore(79.9)).toBe(SignalBand.high);
    expect(bandForScore(62)).toBe(SignalBand.high);
    expect(bandForScore(61.9)).toBe(SignalBand.signal);
    expect(bandForScore(42)).toBe(SignalBand.signal);
    expect(bandForScore(41.9)).toBe(SignalBand.low);
    expect(bandForScore(25)).toBe(SignalBand.low);
    expect(bandForScore(24.9)).toBe(SignalBand.noise);
    expect(bandForScore(0)).toBe(SignalBand.noise);
  });

  test('scoring is deterministic', () => {
    const input = makeSignalInput({
      importance: Priority.high,
      dueDate: days(4),
      unlocksCount: 1,
      project: makeProjectContext(Priority.high),
    });
    expect(engine.score(input, now)).toEqual(engine.score(input, now));
  });
});
