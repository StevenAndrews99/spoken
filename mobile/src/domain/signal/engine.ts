import { clamp, decay, diminishing, roundTo, unit } from '../core/math';
import { priorityNormalized } from '../core/priority';
import { SignalBand, bandForScore, bandScoreRange } from './band';
import type { SignalInput } from './input';
import type { SignalContribution, SignalScore } from './score';
import {
  DEFAULT_SIGNAL_WEIGHTS,
  SIGNAL_FACTORS,
  type SignalFactor,
  type SignalWeights,
  totalWeight,
} from './weights';

const SECONDS_PER_DAY = 86_400;

/**
 * The v1 Signal Engine: deterministic, explainable, no network, no model.
 *
 * Design rules baked in here:
 * - Urgency is scaled by importance, so a trivial task due today cannot
 *   outrank consequential strategic work.
 * - Effort carries a deliberately tiny weight; it breaks ties between
 *   otherwise-equal work, it does not decide what matters.
 * - Blocked work is damped rather than hidden: it still matters, it just is
 *   not actionable yet.
 * - Every score keeps its per-factor contributions so the UI can say why.
 */
export class SignalEngine {
  constructor(public weights: SignalWeights = DEFAULT_SIGNAL_WEIGHTS) {}

  score(input: SignalInput, now: Date = new Date()): SignalScore {
    const importance = priorityNormalized(input.importance);

    const values: Record<SignalFactor, number> = {
      alignment: this.alignmentFactor(input),
      importance,
      urgency: this.effectiveUrgency(input, now, importance),
      leverage: diminishing(input.unlocksCount, 2),
      dependency: input.othersAreWaiting ? 1 : 0,
      effort: this.effortFactor(input.estimatedDuration),
      staleness: diminishing(input.postponementCount, 3),
    };

    const total = totalWeight(this.weights);
    let weighted = 0;
    const contributions: SignalContribution[] = [];

    for (const factor of SIGNAL_FACTORS) {
      const value = unit(values[factor]);
      const weight = this.weights[factor];
      const points = total > 0 ? (value * weight) / total : 0;
      weighted += points;
      contributions.push({
        factor,
        value: roundTo(value, 3),
        contribution: roundTo(points * 100, 2),
      });
    }

    let raw = unit(weighted) * 100;
    if (input.isBlocked) raw *= this.weights.blockedMultiplier;
    raw = roundTo(raw, 1);

    // Parked work keeps its computed score for ordering but is always
    // presented as Someday.
    if (input.isSomeday) {
      const range = bandScoreRange(SignalBand.someday);
      return {
        score: clamp(raw, range.min, range.max),
        band: SignalBand.someday,
        isOverridden: false,
        isBlocked: input.isBlocked,
        contributions,
      };
    }

    if (input.manualBand != null) {
      const range = bandScoreRange(input.manualBand);
      return {
        score: clamp(raw, range.min, range.max),
        band: input.manualBand,
        isOverridden: true,
        isBlocked: input.isBlocked,
        contributions,
      };
    }

    return {
      score: raw,
      band: bandForScore(raw),
      isOverridden: false,
      isBlocked: input.isBlocked,
      contributions,
    };
  }

  /**
   * How strongly this action supports something the user has said matters.
   *
   * Unlinked work sits at a neutral baseline rather than being punished —
   * plenty of legitimate tasks never belong to a project.
   */
  private alignmentFactor(input: SignalInput): number {
    const baseline = 0.35;
    const linked: number[] = [];

    if (input.project) {
      const value = priorityNormalized(input.project.priority);
      linked.push(input.project.isActive ? value : value * 0.4);
    }
    if (input.goal) {
      const value = priorityNormalized(input.goal.priority);
      linked.push(input.goal.isActive ? value : value * 0.4);
    }

    if (linked.length === 0) return baseline;

    const average = linked.reduce((a, b) => a + b, 0) / linked.length;
    const strongest = Math.max(...linked);
    // Lean on the strongest link so one important connection is not diluted
    // by a second, weaker one.
    const blend = strongest * 0.6 + average * 0.4;

    let alignment = baseline + (1 - baseline) * blend;

    // A goal within reach deserves a small closing push.
    if (input.goal?.isActive && input.goal.progress >= 0.6) {
      alignment += 0.05 * input.goal.progress;
    }
    return unit(alignment);
  }

  /**
   * Raw deadline pressure from the task and, more weakly, from the deadlines
   * of the project or goal it serves.
   */
  private rawUrgency(input: SignalInput, now: Date): number {
    let urgency = this.deadlineUrgency(input.dueDate, now, input.isHardDeadline) ?? 0.12;

    // An imminent project or goal deadline makes its work more pressing even
    // when the individual task carries no date of its own.
    const inherited = [input.project?.targetDate, input.goal?.targetDate]
      .map((date) => this.deadlineUrgency(date, now, true))
      .filter((value): value is number => value != null);

    if (inherited.length > 0) {
      urgency = Math.max(urgency, Math.max(...inherited) * 0.6);
    }
    return unit(urgency);
  }

  private deadlineUrgency(
    date: Date | null | undefined,
    now: Date,
    isHard: boolean,
  ): number | null {
    if (date == null) return null;
    const days = (date.getTime() - now.getTime()) / (SECONDS_PER_DAY * 1000);
    const raw =
      days <= 0 ? 1 : 0.85 * decay(days, this.weights.urgencyHalfLifeDays) + 0.15;
    return isHard ? raw : raw * 0.75;
  }

  /**
   * Urgency scaled by importance.
   *
   * This single line is what stops the app becoming a deadline treadmill:
   * being due today only counts fully if the outcome actually matters.
   */
  private effectiveUrgency(input: SignalInput, now: Date, importance: number): number {
    const floor = unit(this.weights.urgencyImportanceFloor);
    const scale = floor + (1 - floor) * importance;
    return this.rawUrgency(input, now) * scale;
  }

  /**
   * A gentle bias toward work that can actually be finished in the time
   * available. Weighted low on purpose.
   */
  private effortFactor(duration: number | null | undefined): number {
    if (duration == null || duration <= 0) return 0.5;
    const minutes = duration / 60;
    if (minutes < 15) return 0.9;
    if (minutes < 30) return 0.75;
    if (minutes < 60) return 0.55;
    if (minutes < 120) return 0.35;
    return 0.2;
  }
}
