import { SignalBand } from './band';
import { factorReason, type SignalFactor } from './weights';

/** One factor's contribution to a score, retained so the UI can explain itself. */
export interface SignalContribution {
  factor: SignalFactor;
  /** The normalised 0...1 value of this factor for this task. */
  value: number;
  /** How many points of the final score it produced. */
  contribution: number;
}

/** The result of scoring a task. */
export interface SignalScore {
  /** 0...100. */
  score: number;
  band: SignalBand;
  /** True when the band came from a user override rather than the calculation. */
  isOverridden: boolean;
  /** True when unmet prerequisites damped the score. */
  isBlocked: boolean;
  contributions: SignalContribution[];
}

/** The factors that did the most to lift this score, strongest first. */
export function topDrivers(score: SignalScore, limit = 2): SignalContribution[] {
  return score.contributions
    .filter((c) => c.contribution > 0.01)
    .sort((a, b) => b.contribution - a.contribution)
    .slice(0, limit);
}

/** A short sentence explaining the score, in the product's voice. */
export function explainScore(score: SignalScore): string {
  if (score.isOverridden) return 'You set this one yourself.';
  if (score.isBlocked) return 'Waiting on something else first.';

  const drivers = topDrivers(score);
  if (drivers.length === 0) return 'Nothing here ties it to a priority yet.';
  if (drivers.length > 1) {
    return `Because ${factorReason(drivers[0].factor)} and ${factorReason(drivers[1].factor)}.`;
  }
  return `Because ${factorReason(drivers[0].factor)}.`;
}

export function makeSignalScore(overrides: Partial<SignalScore> = {}): SignalScore {
  return {
    score: 0,
    band: SignalBand.noise,
    isOverridden: false,
    isBlocked: false,
    contributions: [],
    ...overrides,
  };
}
