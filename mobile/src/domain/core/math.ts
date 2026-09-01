/** Small numeric helpers shared by the scoring engines. */

export function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

/** Clamps to the 0...1 unit interval. */
export function unit(value: number): number {
  return clamp(value, 0, 1);
}

/**
 * Exponential decay with a half-life, in the same units as `age`.
 * Returns 1 at `age === 0` and 0.5 at `age === halfLife`.
 */
export function decay(age: number, halfLife: number): number {
  if (halfLife <= 0) return age <= 0 ? 1 : 0;
  if (age <= 0) return 1;
  return Math.pow(0.5, age / halfLife);
}

/**
 * Saturating curve mapping `0..∞` onto `0..1`.
 *
 * Used wherever "more" should mean "more, but with diminishing returns" —
 * fifteen trivial completions must not out-weigh one real milestone.
 */
export function saturate(value: number, midpoint: number): number {
  if (value <= 0 || midpoint <= 0) return 0;
  return value / (value + midpoint);
}

/** Diminishing-returns curve for small integer counts. */
export function diminishing(count: number, scale: number): number {
  if (count <= 0 || scale <= 0) return 0;
  return 1 - Math.exp(-count / scale);
}

/**
 * Rounds half away from zero, matching Swift's `rounded()`.
 *
 * `Math.round` breaks ties toward positive infinity, which disagrees on
 * negative values — and momentum trends are routinely negative.
 */
export function roundHalfAwayFromZero(value: number): number {
  return value < 0 ? -Math.round(-value) : Math.round(value);
}

/**
 * Rounds to a fixed number of decimal places. Keeps stored scores stable
 * across recalculation so lists do not re-sort on floating-point noise.
 */
export function roundTo(value: number, places: number): number {
  const factor = Math.pow(10, places);
  return roundHalfAwayFromZero(value * factor) / factor;
}
