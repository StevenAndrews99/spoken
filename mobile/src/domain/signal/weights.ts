/**
 * The factors the engine reasons about. Kept as a named list so the UI can
 * explain a score ("this is high because it unblocks three other tasks")
 * without hard-coding strings next to the maths.
 */
export const SIGNAL_FACTORS = [
  'alignment',
  'importance',
  'urgency',
  'leverage',
  'dependency',
  'effort',
  'staleness',
] as const;

export type SignalFactor = (typeof SIGNAL_FACTORS)[number];

export function factorTitle(factor: SignalFactor): string {
  switch (factor) {
    case 'alignment':
      return 'Strategic alignment';
    case 'importance':
      return 'Importance';
    case 'urgency':
      return 'Urgency';
    case 'leverage':
      return 'Unlocks other work';
    case 'dependency':
      return 'Someone is waiting';
    case 'effort':
      return 'Effort';
    case 'staleness':
      return 'Keeps getting pushed';
  }
}

/** Short phrase used in the "why this matters" explanation row. */
export function factorReason(factor: SignalFactor): string {
  switch (factor) {
    case 'alignment':
      return 'it supports a priority project or goal';
    case 'importance':
      return 'the outcome matters';
    case 'urgency':
      return 'a deadline is close';
    case 'leverage':
      return 'it unblocks other work';
    case 'dependency':
      return 'someone else is waiting';
    case 'effort':
      return 'it is quick to finish';
    case 'staleness':
      return 'it has been postponed before';
  }
}

/**
 * Tunable weights for the deterministic engine.
 *
 * Exposing these as data rather than constants is what lets a later
 * intelligence layer propose personalised weights without rewriting scoring,
 * and lets the user nudge the model in Settings.
 */
export interface SignalWeights {
  alignment: number;
  importance: number;
  urgency: number;
  leverage: number;
  dependency: number;
  effort: number;
  staleness: number;

  /**
   * Multiplier applied when prerequisites are unmet. Blocked work is not
   * unimportant, it is simply not actionable today.
   */
  blockedMultiplier: number;
  /** Half-life in days used to decay deadline urgency. */
  urgencyHalfLifeDays: number;
  /**
   * How much of urgency survives when importance is at rock bottom.
   *
   * This is the anti-"tyranny of the urgent" dial: at 0.4, a trivial task due
   * today keeps only 40% of its urgency, so it cannot bulldoze genuinely
   * consequential work.
   */
  urgencyImportanceFloor: number;
}

export const DEFAULT_SIGNAL_WEIGHTS: SignalWeights = {
  alignment: 0.28,
  importance: 0.26,
  urgency: 0.18,
  leverage: 0.11,
  dependency: 0.06,
  effort: 0.04,
  staleness: 0.07,
  blockedMultiplier: 0.4,
  urgencyHalfLifeDays: 6,
  urgencyImportanceFloor: 0.4,
};

export function factorWeight(weights: SignalWeights, factor: SignalFactor): number {
  return weights[factor];
}

export function totalWeight(weights: SignalWeights): number {
  return SIGNAL_FACTORS.reduce((sum, factor) => sum + weights[factor], 0);
}
