import { clamp, decay, roundTo, saturate } from '../core/math';
import {
  MomentumState,
  eventEnergy,
  type MomentumEvent,
  type MomentumInput,
  type MomentumResult,
} from './momentum';

const MS_PER_DAY = 86_400_000;

/**
 * Turns project activity into a momentum reading.
 *
 * The rule that shapes the whole design: momentum measures *progress*, not
 * activity. Fifteen small completions must not out-score one real milestone,
 * so raw energy is compressed through a saturating curve and milestones carry
 * far more energy than chores.
 */
export class MomentumEngine {
  constructor(
    /** Energy at which a project reads as roughly half its maximum momentum. */
    public midpoint = 6,
    /** Half-life, in days, applied to every event's energy. */
    public halfLifeDays = 7,
  ) {}

  evaluate(input: MomentumInput, now: Date = new Date()): MomentumResult {
    const window = Math.max(1, input.windowDays);
    const windowStart = new Date(now.getTime() - window * MS_PER_DAY);
    const previousStart = new Date(now.getTime() - 2 * window * MS_PER_DAY);

    const current = this.energy(input.events, windowStart, now, now);
    // The previous window is decayed relative to its own end so the two numbers
    // are measured on the same scale and the trend is meaningful.
    const previous = this.energy(input.events, previousStart, windowStart, windowStart);

    let score = 100 * saturate(current, this.midpoint);
    // Open high-signal work that nobody is touching drags the reading down.
    score *= 1 - 0.03 * Math.min(input.stalledTaskCount, 5);
    score = roundTo(clamp(score, 0, 100), 1);

    const previousScore = roundTo(100 * saturate(previous, this.midpoint), 1);

    const past = input.events
      .map((event) => event.date.getTime())
      .filter((time) => time <= now.getTime());
    const lastActivity = past.length > 0 ? Math.max(...past) : null;
    const daysSinceLastActivity =
      lastActivity == null ? null : Math.floor((now.getTime() - lastActivity) / MS_PER_DAY);

    return {
      score,
      previousScore,
      state: this.state(score, previousScore, daysSinceLastActivity, input.windowDays),
      daysSinceLastActivity,
    };
  }

  private energy(
    events: MomentumEvent[],
    from: Date,
    to: Date,
    reference: Date,
  ): number {
    return events.reduce((total, event) => {
      const time = event.date.getTime();
      if (time <= from.getTime() || time > to.getTime()) return total;
      const ageDays = Math.max(0, (reference.getTime() - time) / MS_PER_DAY);
      return total + eventEnergy(event) * decay(ageDays, this.halfLifeDays);
    }, 0);
  }

  private state(
    score: number,
    previousScore: number,
    daysSinceLastActivity: number | null,
    windowDays: number,
  ): MomentumState {
    // Dormant means nobody has touched this, not that the work was small.
    // A project worked on three days ago is stalling at worst.
    if (daysSinceLastActivity == null) return MomentumState.dormant;
    if (daysSinceLastActivity >= windowDays) return MomentumState.dormant;

    const delta = score - previousScore;
    if (score >= 30 && delta >= 8) return MomentumState.accelerating;
    if (score < 20 || delta <= -15) return MomentumState.stalling;
    if (score >= 45) return MomentumState.moving;
    return MomentumState.steady;
  }
}
