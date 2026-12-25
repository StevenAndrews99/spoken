/**
 * The user-facing bucket a signal score falls into.
 *
 * Bands exist because a bare 0-100 number is not something a person can act
 * on. The wording is deliberately gentle: `noise` is a statement about
 * *timing*, not about worth.
 */
export const SignalBand = {
  someday: 0,
  noise: 1,
  low: 2,
  signal: 3,
  high: 4,
  critical: 5,
} as const;

export type SignalBand = (typeof SignalBand)[keyof typeof SignalBand];

export const ALL_BANDS: readonly SignalBand[] = [
  SignalBand.someday,
  SignalBand.noise,
  SignalBand.low,
  SignalBand.signal,
  SignalBand.high,
  SignalBand.critical,
];

/** A score at or above this earns the band. */
export function bandMinimumScore(band: SignalBand): number {
  switch (band) {
    case SignalBand.someday:
    case SignalBand.noise:
      return 0;
    case SignalBand.low:
      return 25;
    case SignalBand.signal:
      return 42;
    case SignalBand.high:
      return 62;
    case SignalBand.critical:
      return 80;
  }
}

export function bandForScore(score: number): SignalBand {
  if (score >= bandMinimumScore(SignalBand.critical)) return SignalBand.critical;
  if (score >= bandMinimumScore(SignalBand.high)) return SignalBand.high;
  if (score >= bandMinimumScore(SignalBand.signal)) return SignalBand.signal;
  if (score >= bandMinimumScore(SignalBand.low)) return SignalBand.low;
  return SignalBand.noise;
}

/**
 * The score interval a band occupies. Used when the user overrides a band: the
 * computed score is clamped into the chosen band so ordering inside that band
 * is still driven by the calculation.
 */
export function bandScoreRange(band: SignalBand): { min: number; max: number } {
  switch (band) {
    case SignalBand.critical:
      return { min: 80, max: 100 };
    case SignalBand.high:
      return { min: 62, max: 79.99 };
    case SignalBand.signal:
      return { min: 42, max: 61.99 };
    case SignalBand.low:
      return { min: 25, max: 41.99 };
    case SignalBand.noise:
    case SignalBand.someday:
      return { min: 0, max: 24.99 };
  }
}

export function bandTitle(band: SignalBand): string {
  switch (band) {
    case SignalBand.critical:
      return 'Critical Signal';
    case SignalBand.high:
      return 'High Signal';
    case SignalBand.signal:
      return 'Signal';
    case SignalBand.low:
      return 'Low Signal';
    case SignalBand.noise:
      return 'Noise';
    case SignalBand.someday:
      return 'Someday';
  }
}

/** Short form for dense UI such as task rows. */
export function bandShortTitle(band: SignalBand): string {
  switch (band) {
    case SignalBand.critical:
      return 'Critical';
    case SignalBand.high:
      return 'High';
    case SignalBand.signal:
      return 'Signal';
    case SignalBand.low:
      return 'Low';
    case SignalBand.noise:
      return 'Noise';
    case SignalBand.someday:
      return 'Someday';
  }
}

/**
 * Everything at `signal` and above counts as meaningful work when computing
 * the weekly Signal Ratio.
 */
export function bandIsMeaningful(band: SignalBand): boolean {
  return band >= SignalBand.signal;
}

/** Bands that belong in the Noise Filter review queue. */
export function bandNeedsReview(band: SignalBand): boolean {
  return band === SignalBand.noise || band === SignalBand.low;
}

/** Whether the badge should be drawn boldly or stated quietly. */
export function bandIsProminent(band: SignalBand): boolean {
  return band >= SignalBand.high;
}
