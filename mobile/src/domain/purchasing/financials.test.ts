import { describe, expect, test } from 'vitest';
import { makeRange } from '../core/dates';
import { dollars, formatMoney, parseMoney, toDecimalString } from './money';
import {
  firstYearTotal,
  remainingSpend,
  summarise,
  summariseByProject,
  totalPotential,
  upcomingSpend,
} from './financials';
import {
  CostCadence,
  PurchaseNecessity,
  PurchaseStatus,
  lineSubtotal,
  lineTotal,
  makePurchaseLine,
  makeRecurringCost,
  type PurchaseLine,
} from './purchasing';

const musicProduction = 'music';

/** The example from the brief, priced end to end. */
function cart(): PurchaseLine[] {
  return [
    makePurchaseLine('a', dollars(199), {
      status: PurchaseStatus.planned,
      necessity: PurchaseNecessity.needed,
      projectId: musicProduction,
    }),
    makePurchaseLine('b', dollars(499), {
      status: PurchaseStatus.planned,
      necessity: PurchaseNecessity.needed,
      projectId: musicProduction,
    }),
    makePurchaseLine('c', dollars(249), {
      status: PurchaseStatus.saved,
      necessity: PurchaseNecessity.nice,
      projectId: musicProduction,
    }),
    makePurchaseLine('d', dollars(299), {
      status: PurchaseStatus.idea,
      projectId: musicProduction,
    }),
  ];
}

describe('Purchasing and project cost', () => {
  test('planned cart totals are exact', () => {
    const summary = summarise(cart(), []);
    expect(summary.planned).toBe(dollars(698));
    expect(summary.considering).toBe(dollars(548));
    expect(totalPotential(summary)).toBe(dollars(1246));
    expect(summary.itemCount).toBe(4);
  });

  /** Currency arithmetic that binary floating point gets wrong. */
  test('money arithmetic is exact', () => {
    const lines = Array.from({ length: 10 }, (_, i) =>
      makePurchaseLine(`x${i}`, dollars(0.1), { status: PurchaseStatus.planned }),
    );
    expect(summarise(lines, []).planned).toBe(dollars(1));
    // The float trap this avoids.
    expect(0.1 * 3).not.toBe(0.3);
    expect(dollars(0.1) * 3).toBe(dollars(0.3));
  });

  test('quantity, tax and shipping all land in the total', () => {
    const line = makePurchaseLine('q', dollars(24.99), {
      quantity: 3,
      estimatedTax: dollars(6.19),
      estimatedShipping: dollars(9.99),
      status: PurchaseStatus.planned,
    });
    expect(lineSubtotal(line)).toBe(dollars(74.97));
    expect(lineTotal(line)).toBe(dollars(91.15));
    expect(toDecimalString(lineTotal(line))).toBe('91.15');
  });

  test('canceled items cost nothing', () => {
    const lines = cart();
    lines[0].status = PurchaseStatus.canceled;
    const summary = summarise(lines, []);
    expect(summary.planned).toBe(dollars(499));
    expect(summary.itemCount).toBe(3);
  });

  test('ordered and purchased both read as committed', () => {
    const lines = cart();
    lines[0].status = PurchaseStatus.ordered;
    lines[1].status = PurchaseStatus.purchased;
    const summary = summarise(lines, []);
    expect(summary.committed).toBe(dollars(698));
    expect(summary.planned).toBe(0);
    expect(remainingSpend(summary)).toBe(0);
  });

  test('subscriptions are normalised to monthly and annual', () => {
    const summary = summarise([], [
      makeRecurringCost('m', dollars(12.99), CostCadence.monthly),
      makeRecurringCost('y', dollars(99), CostCadence.annual),
      makeRecurringCost('q', dollars(30), CostCadence.quarterly),
    ]);
    expect(summary.annualRecurring).toBe(dollars(374.88));
    expect(summary.monthlyRecurring).toBe(dollars(31.24));
  });

  test('inactive subscriptions are not billed', () => {
    const summary = summarise([], [
      makeRecurringCost('m', dollars(50), CostCadence.monthly, { isActive: false }),
    ]);
    expect(summary.monthlyRecurring).toBe(0);
  });

  test('first-year total includes subscriptions', () => {
    const summary = summarise(cart(), [
      makeRecurringCost('m', dollars(10), CostCadence.monthly),
    ]);
    expect(firstYearTotal(summary)).toBe(dollars(1366));
  });

  test('costs split by project, with the general list kept separate', () => {
    const lines = [
      ...cart(),
      makePurchaseLine('general', dollars(40), { status: PurchaseStatus.planned }),
    ];
    const summaries = summariseByProject(lines, []);
    expect(totalPotential(summaries.get(musicProduction)!)).toBe(dollars(1246));
    expect(summaries.get('')!.planned).toBe(dollars(40));
  });

  test('upcoming spend counts only unbought items inside the window', () => {
    const now = new Date(1_770_000_000_000);
    const lines = cart();
    lines[1].status = PurchaseStatus.purchased;

    const targets = new Map<string, Date>([
      [lines[0].id, new Date(now.getTime() + 5 * 86_400_000)],
      [lines[1].id, new Date(now.getTime() + 5 * 86_400_000)],
      [lines[2].id, new Date(now.getTime() + 90 * 86_400_000)],
    ]);
    const range = makeRange(now, new Date(now.getTime() + 30 * 86_400_000));
    expect(upcomingSpend(lines, targets, range)).toBe(dollars(199));
  });

  test('an empty list costs nothing', () => {
    const summary = summarise([], []);
    expect(totalPotential(summary)).toBe(0);
    expect(firstYearTotal(summary)).toBe(0);
  });

  test('typed amounts parse without a float round-trip', () => {
    expect(parseMoney('19.99')).toBe(1999);
    expect(parseMoney('1,299.50')).toBe(129_950);
    expect(parseMoney('1299')).toBe(129_900);
    expect(parseMoney('.5')).toBe(50);
    expect(parseMoney('')).toBe(0);
    expect(parseMoney('abc')).toBe(0);
    expect(parseMoney('0.005')).toBe(1);
    expect(formatMoney(dollars(1246), 'USD')).toContain('1,246');
  });
});
