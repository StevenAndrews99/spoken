import { priorityNormalized, type Priority } from '../core/priority';
import { roundTo, unit } from '../core/math';

/**
 * How a project is trending. Five states rather than a bare number, because
 * "stalling" is the one a person needs to act on.
 */
export const MomentumState = {
  dormant: 0,
  stalling: 1,
  steady: 2,
  moving: 3,
  accelerating: 4,
} as const;

export type MomentumState = (typeof MomentumState)[keyof typeof MomentumState];

export function momentumTitle(state: MomentumState): string {
  switch (state) {
    case MomentumState.accelerating:
      return 'Accelerating';
    case MomentumState.moving:
      return 'Moving';
    case MomentumState.steady:
      return 'Steady';
    case MomentumState.stalling:
      return 'Stalling';
    case MomentumState.dormant:
      return 'Dormant';
  }
}

export function momentumSummary(state: MomentumState): string {
  switch (state) {
    case MomentumState.accelerating:
      return 'Picking up speed.';
    case MomentumState.moving:
      return 'Making steady progress.';
    case MomentumState.steady:
      return 'Ticking along.';
    case MomentumState.stalling:
      return 'Losing pace.';
    case MomentumState.dormant:
      return 'Nothing has moved here in a while.';
  }
}

export type MomentumEventKind =
  | { type: 'taskCompleted'; signalScore: number }
  | { type: 'milestoneReached'; importance: Priority }
  | { type: 'kpiProgressed'; normalizedDelta: number }
  | { type: 'focusSession'; minutes: number };

/**
 * Something that happened on a project. Momentum is built from these rather
 * than from a task count, so that finishing one real milestone outweighs
 * clearing a pile of small chores.
 */
export interface MomentumEvent {
  date: Date;
  kind: MomentumEventKind;
}

/** How much an event moves the needle, before time decay. */
export function eventEnergy(event: MomentumEvent): number {
  const kind = event.kind;
  switch (kind.type) {
    case 'taskCompleted': {
      // Compressed so trivial completions contribute a token amount.
      const weight = unit(kind.signalScore / 100);
      return 0.2 + 0.8 * Math.pow(weight, 1.5);
    }
    case 'milestoneReached':
      return 3 + 3 * priorityNormalized(kind.importance);
    case 'kpiProgressed':
      return 4 * unit(kind.normalizedDelta);
    case 'focusSession':
      return Math.min(1.5, (Math.max(0, kind.minutes) / 60) * 0.5);
  }
}

export interface MomentumInput {
  events: MomentumEvent[];
  /**
   * Length of the trailing window, in days. The window immediately before it
   * is used to derive the trend.
   */
  windowDays: number;
  /** Open, high-signal work on this project that has not been touched. */
  stalledTaskCount: number;
  targetDate?: Date | null;
}

export function makeMomentumInput(
  events: MomentumEvent[],
  options: Partial<Omit<MomentumInput, 'events'>> = {},
): MomentumInput {
  return {
    events,
    windowDays: options.windowDays ?? 14,
    stalledTaskCount: options.stalledTaskCount ?? 0,
    targetDate: options.targetDate ?? null,
  };
}

export interface MomentumResult {
  /** 0...100 for the current window. */
  score: number;
  /** Score for the preceding window, for the trend arrow. */
  previousScore: number;
  state: MomentumState;
  daysSinceLastActivity: number | null;
}

export function momentumTrend(result: MomentumResult): number {
  return roundTo(result.score - result.previousScore, 1);
}
