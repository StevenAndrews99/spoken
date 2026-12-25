import { clamp, roundTo } from '../core/math';

export type SpokeKind = 'role' | 'area';

export type SpokeStatus =
  | { type: 'onTrack' }
  | { type: 'underAttended'; gap: number }
  | { type: 'overAttended'; gap: number };

/** One spoke of the Personal Wheel: a role or area the user watches. */
export interface WheelSpoke {
  id: string;
  name: string;
  kind: SpokeKind;
  /** Share of attention the user *said* they wanted here, 0...1. */
  intendedShare: number;
  /** Share of tracked effort that actually landed here, 0...1. */
  actualShare: number;
  /** Seconds. */
  effort: number;
}

export function spokeDelta(spoke: WheelSpoke): number {
  return roundTo(spoke.actualShare - spoke.intendedShare, 4);
}

/**
 * Tolerance is proportional, so a 5% intention is not flagged for the same
 * absolute drift as a 40% one.
 */
export function spokeStatus(spoke: WheelSpoke): SpokeStatus {
  const delta = spokeDelta(spoke);
  const tolerance = Math.max(0.05, spoke.intendedShare * 0.35);
  if (delta < -tolerance) return { type: 'underAttended', gap: -delta };
  if (delta > tolerance) return { type: 'overAttended', gap: delta };
  return { type: 'onTrack' };
}

export function spokeStatusTitle(status: SpokeStatus): string {
  switch (status.type) {
    case 'onTrack':
      return 'On track';
    case 'underAttended':
      return 'Less than you intended';
    case 'overAttended':
      return 'More than you intended';
  }
}

/**
 * Intended attention versus actual attention.
 *
 * The point is emphatically *not* that every spoke should be equal. It is that
 * the user gets to declare a shape, then see whether their week matched it.
 */
export interface PersonalWheel {
  spokes: WheelSpoke[];
  trackedEffort: number;
  intentionalEffort: number;
}

export const EMPTY_WHEEL: PersonalWheel = {
  spokes: [],
  trackedEffort: 0,
  intentionalEffort: 0,
};

export function wheelHasData(wheel: PersonalWheel): boolean {
  return wheel.trackedEffort > 0;
}

/**
 * 0...100. How closely the week's shape matched the intended shape.
 *
 * Derived from total variation distance between the two distributions, so it
 * is a genuine similarity measure rather than an average of gaps.
 */
export function wheelAlignmentScore(wheel: PersonalWheel): number {
  if (wheel.trackedEffort <= 0 || wheel.spokes.length === 0) return 0;
  const distance =
    wheel.spokes.reduce((sum, spoke) => sum + Math.abs(spokeDelta(spoke)), 0) / 2;
  return roundTo(clamp((1 - distance) * 100, 0, 100), 1);
}

export function mostNeglectedSpoke(wheel: PersonalWheel): WheelSpoke | null {
  // With no tracked effort every spoke looks neglected, which says nothing
  // useful. Stay quiet until there is something to report.
  if (!wheelHasData(wheel)) return null;

  const under = wheel.spokes.filter((s) => spokeStatus(s).type === 'underAttended');
  if (under.length === 0) return null;
  return under.reduce((worst, spoke) =>
    spoke.intendedShare - spoke.actualShare > worst.intendedShare - worst.actualShare
      ? spoke
      : worst,
  );
}

/** The declared shape of a user's wheel. */
export interface WheelIntention {
  id: string;
  name: string;
  kind: SpokeKind;
  /**
   * Relative weight. Weights are normalised, so the user can enter 30/25/15
   * without them having to add up to anything in particular.
   */
  weight: number;
}

/**
 * Effort attributed to one spoke. A task linked to two roles splits its time
 * between them rather than double-counting it.
 */
export interface EffortAllocation {
  spokeId: string;
  duration: number;
}

export function buildPersonalWheel(
  intentions: WheelIntention[],
  allocations: EffortAllocation[],
  intentionalEffort = 0,
): PersonalWheel {
  const effortBySpoke = new Map<string, number>();
  for (const allocation of allocations) {
    if (allocation.duration <= 0) continue;
    effortBySpoke.set(
      allocation.spokeId,
      (effortBySpoke.get(allocation.spokeId) ?? 0) + allocation.duration,
    );
  }

  // Effort against spokes the user is not tracking still counts toward the
  // total, otherwise the shares would silently inflate.
  const trackedEffort = allocations.reduce(
    (sum, allocation) => sum + Math.max(0, allocation.duration),
    0,
  );
  const weightTotal = intentions.reduce(
    (sum, intention) => sum + Math.max(0, intention.weight),
    0,
  );

  const spokes = intentions.map<WheelSpoke>((intention) => {
    const effort = effortBySpoke.get(intention.id) ?? 0;
    return {
      id: intention.id,
      name: intention.name,
      kind: intention.kind,
      intendedShare:
        weightTotal > 0 ? roundTo(Math.max(0, intention.weight) / weightTotal, 4) : 0,
      actualShare: trackedEffort > 0 ? roundTo(effort / trackedEffort, 4) : 0,
      effort,
    };
  });

  return { spokes, trackedEffort, intentionalEffort };
}
