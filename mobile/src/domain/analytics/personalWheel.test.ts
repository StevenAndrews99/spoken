import { describe, expect, test } from 'vitest';
import {
  buildPersonalWheel,
  mostNeglectedSpoke,
  spokeStatus,
  wheelAlignmentScore,
  wheelHasData,
  type WheelIntention,
} from './personalWheel';

const professional = 'professional';
const family = 'family';
const physical = 'physical';

const intentions: WheelIntention[] = [
  { id: professional, name: 'Professional', kind: 'area', weight: 50 },
  { id: family, name: 'Family', kind: 'role', weight: 30 },
  { id: physical, name: 'Physical', kind: 'area', weight: 20 },
];

describe('Personal Wheel', () => {
  test('intended weights are normalised, so they need not add to 100', () => {
    const wheel = buildPersonalWheel(
      [
        { id: professional, name: 'Professional', kind: 'area', weight: 3 },
        { id: family, name: 'Family', kind: 'role', weight: 1 },
      ],
      [],
    );
    expect(wheel.spokes[0].intendedShare).toBe(0.75);
    expect(wheel.spokes[1].intendedShare).toBe(0.25);
  });

  test('a week matching its intention scores near perfect alignment', () => {
    const wheel = buildPersonalWheel(intentions, [
      { spokeId: professional, duration: 5 * 3600 },
      { spokeId: family, duration: 3 * 3600 },
      { spokeId: physical, duration: 2 * 3600 },
    ]);
    expect(wheelAlignmentScore(wheel)).toBeGreaterThan(99);
    expect(wheel.spokes.every((s) => spokeStatus(s).type === 'onTrack')).toBe(true);
  });

  test('a lopsided week is flagged, and names what was neglected', () => {
    const wheel = buildPersonalWheel(intentions, [
      { spokeId: professional, duration: 20 * 3600 },
      { spokeId: family, duration: 1 * 3600 },
    ]);
    expect(wheelAlignmentScore(wheel)).toBeLessThan(70);
    expect(mostNeglectedSpoke(wheel)?.id).toBe(family);
  });

  test('small intentions get proportional tolerance', () => {
    const wheel = buildPersonalWheel(
      [
        { id: professional, name: 'Professional', kind: 'area', weight: 95 },
        { id: physical, name: 'Physical', kind: 'area', weight: 5 },
      ],
      [
        { spokeId: professional, duration: 95 * 60 },
        { spokeId: physical, duration: 5 * 60 },
      ],
    );
    expect(wheel.spokes.every((s) => spokeStatus(s).type === 'onTrack')).toBe(true);
  });

  test('a wheel with no tracked effort reports no data rather than zeros', () => {
    const wheel = buildPersonalWheel(intentions, []);
    expect(wheelHasData(wheel)).toBe(false);
    expect(wheelAlignmentScore(wheel)).toBe(0);
    expect(mostNeglectedSpoke(wheel)).toBeNull();
  });

  test('effort on untracked spokes still counts toward the total', () => {
    const wheel = buildPersonalWheel(intentions, [
      { spokeId: professional, duration: 5 * 3600 },
      { spokeId: 'something-else', duration: 5 * 3600 },
    ]);
    expect(wheel.spokes[0].actualShare).toBe(0.5);
    expect(wheel.trackedEffort).toBe(10 * 3600);
  });
});
