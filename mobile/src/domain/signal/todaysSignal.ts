import { SignalBand as Band } from './band';
import type { SignalScore } from './score';

/** Fallback when the user has not estimated a task, in seconds. */
export const ASSUMED_TASK_DURATION = 30 * 60;

/** A task offered up as a candidate for today. */
export interface SignalCandidate {
  id: string;
  signal: SignalScore;
  /** Seconds. */
  estimatedDuration?: number | null;
  projectId?: string | null;
  /** Already blocked out on the calendar for today. */
  isScheduledToday: boolean;
  /** A hard commitment that lands today or has already slipped. */
  isDueTodayOrOverdue: boolean;
  isBlocked: boolean;
}

export function candidateDuration(candidate: SignalCandidate): number {
  return candidate.estimatedDuration ?? ASSUMED_TASK_DURATION;
}

export interface TodaysSignal {
  picks: SignalCandidate[];
  /** Everything that qualified but did not make the shortlist. */
  alsoConsidered: SignalCandidate[];
  totalEstimatedDuration: number;
  /** Time the user actually has, if known. */
  availableDuration?: number | null;
}

export function isOverCapacity(selection: TodaysSignal): boolean {
  if (selection.availableDuration == null) return false;
  return selection.totalEstimatedDuration > selection.availableDuration;
}

export interface TodaysSignalOptions {
  minimumPicks?: number;
  maximumPicks?: number;
  /** Each additional pick from the same project is discounted by this factor. */
  repeatProjectPenalty?: number;
}

/**
 * Chooses the three-to-five actions that would create the most meaningful
 * progress today.
 *
 * A plain "top N by score" list fails in two ways this fixes: it happily
 * proposes eleven hours of work, and it fills every slot from whichever
 * project happens to be hottest. So selection is greedy over score with a
 * per-project penalty, and stops once the day is full.
 */
export class TodaysSignalSelector {
  readonly minimumPicks: number;
  readonly maximumPicks: number;
  readonly repeatProjectPenalty: number;

  constructor(options: TodaysSignalOptions = {}) {
    this.minimumPicks = options.minimumPicks ?? 3;
    this.maximumPicks = options.maximumPicks ?? 5;
    this.repeatProjectPenalty = options.repeatProjectPenalty ?? 0.82;
  }

  select(
    candidates: SignalCandidate[],
    availableDuration: number | null = null,
  ): TodaysSignal {
    // Blocked and parked work is never proposed as today's focus.
    const eligible = candidates.filter(
      (c) => !c.isBlocked && c.signal.band !== Band.someday,
    );

    const remaining = [...eligible].sort((a, b) => {
      if (a.signal.score !== b.signal.score) return b.signal.score - a.signal.score;
      return a.id.localeCompare(b.id);
    });

    const picks: SignalCandidate[] = [];
    const perProject = new Map<string, number>();
    let scheduled = 0;

    while (picks.length < this.maximumPicks && remaining.length > 0) {
      let bestIndex = 0;
      let bestScore = -Infinity;
      for (let i = 0; i < remaining.length; i += 1) {
        const value = this.effectiveScore(remaining[i], perProject);
        if (value > bestScore) {
          bestScore = value;
          bestIndex = i;
        }
      }

      const candidate = remaining[bestIndex];
      const duration = candidateDuration(candidate);

      // Once the minimum is met, drop work the day cannot hold and keep
      // looking. Skipping rather than stopping matters: a commitment that is
      // already due must still be reachable behind a wall of long tasks, and a
      // short task that genuinely fits should not be lost. Items already due or
      // already blocked out are exempt - hiding them would not make them go away.
      if (
        picks.length >= this.minimumPicks &&
        availableDuration != null &&
        scheduled + duration > availableDuration &&
        !candidate.isDueTodayOrOverdue &&
        !candidate.isScheduledToday
      ) {
        remaining.splice(bestIndex, 1);
        continue;
      }

      picks.push(candidate);
      scheduled += duration;
      if (candidate.projectId) {
        perProject.set(candidate.projectId, (perProject.get(candidate.projectId) ?? 0) + 1);
      }
      remaining.splice(bestIndex, 1);
    }

    return {
      picks,
      alsoConsidered: remaining,
      totalEstimatedDuration: scheduled,
      availableDuration,
    };
  }

  private effectiveScore(
    candidate: SignalCandidate,
    perProject: Map<string, number>,
  ): number {
    let score = candidate.signal.score;
    const taken = candidate.projectId ? (perProject.get(candidate.projectId) ?? 0) : 0;
    if (taken > 0) score *= Math.pow(this.repeatProjectPenalty, taken);

    // A commitment that is already due earns its place on the list.
    if (candidate.isDueTodayOrOverdue) score += 6;
    if (candidate.isScheduledToday) score += 3;
    return score;
  }
}
