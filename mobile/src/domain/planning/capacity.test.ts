import { describe, expect, test } from 'vitest';
import {
  capacityLoad,
  capacityReport,
  capacitySummary,
  isOvercommitted,
  makeBusyBlock,
} from './capacity';

const now = new Date(1_770_000_000_000);
const hours = (n: number) => new Date(now.getTime() + n * 3_600_000);
const window = (from: number, to: number) => ({ start: hours(from), end: hours(to) });

describe('Capacity', () => {
  test("overcommitment is reported in the product's own words", () => {
    const report = capacityReport(
      Array.from({ length: 7 }, () => 3 * 3600),
      [makeBusyBlock(hours(2), hours(4))],
      [window(0, 15)],
    );
    expect(isOvercommitted(report)).toBe(true);
    expect(capacityLoad(report)).toBeGreaterThan(1);
    expect(capacitySummary(report)).toBe(
      "You've planned 21h of work but only have 13h free.",
    );
  });

  test('a double-booked hour is only subtracted once', () => {
    const report = capacityReport(
      [],
      [makeBusyBlock(hours(1), hours(3)), makeBusyBlock(hours(2), hours(4))],
      [window(0, 8)],
    );
    expect(report.committedDuration).toBe(3 * 3600);
    expect(report.availableDuration).toBe(5 * 3600);
  });

  test('events outside the working window do not consume it', () => {
    const report = capacityReport([], [makeBusyBlock(hours(-5), hours(-3))], [window(0, 8)]);
    expect(report.availableDuration).toBe(8 * 3600);
  });

  test('events straddling the window edge are clipped', () => {
    const report = capacityReport([], [makeBusyBlock(hours(-1), hours(2))], [window(0, 8)]);
    expect(report.committedDuration).toBe(2 * 3600);
  });

  test('rest is a commitment like any other', () => {
    const report = capacityReport(
      [3600],
      [makeBusyBlock(hours(0), hours(6), true)],
      [window(0, 8)],
    );
    expect(report.availableDuration).toBe(2 * 3600);
  });

  test('a full calendar is described honestly', () => {
    const report = capacityReport([3600], [makeBusyBlock(hours(0), hours(8))], [window(0, 8)]);
    expect(report.availableDuration).toBe(0);
    expect(capacitySummary(report)).toBe('Your calendar is already full.');
  });

  test('nothing planned says so', () => {
    const report = capacityReport([], [], [window(0, 8)]);
    expect(capacitySummary(report)).toBe('Nothing planned yet.');
    expect(isOvercommitted(report)).toBe(false);
  });
});
