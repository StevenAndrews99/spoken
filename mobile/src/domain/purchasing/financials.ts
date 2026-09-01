import { rangeContains, type DateRange } from '../core/dates';
import { divideMoney, type Money } from './money';
import {
  CostCadence,
  lineTotal,
  occurrencesPerYear,
  statusCountsTowardCost,
  statusIsCommitted,
  statusIsPlanned,
  type PurchaseLine,
  type RecurringCost,
} from './purchasing';

/** The money picture for one project, or for everything at once. */
export interface FinancialSummary {
  /** Bought or ordered - money gone or as good as gone. */
  committed: Money;
  /** Firmly planned, not yet bought. */
  planned: Money;
  /** Still under consideration. */
  considering: Money;
  monthlyRecurring: Money;
  annualRecurring: Money;
  itemCount: number;
}

export const EMPTY_SUMMARY: FinancialSummary = {
  committed: 0,
  planned: 0,
  considering: 0,
  monthlyRecurring: 0,
  annualRecurring: 0,
  itemCount: 0,
};

/** What is still to be spent on things already decided on. */
export function remainingSpend(summary: FinancialSummary): Money {
  return summary.planned;
}

/** Everything decided on, bought or not. */
export function committedAndPlanned(summary: FinancialSummary): Money {
  return summary.committed + summary.planned;
}

/** What this costs if the user buys everything currently on the list. */
export function totalPotential(summary: FinancialSummary): Money {
  return summary.committed + summary.planned + summary.considering;
}

/**
 * First-year cost including subscriptions, which is usually the honest figure
 * for "what will this actually cost me".
 */
export function firstYearTotal(summary: FinancialSummary): Money {
  return totalPotential(summary) + summary.annualRecurring;
}

export function annualEquivalent(cost: RecurringCost): Money {
  return cost.amount * occurrencesPerYear(cost.cadence);
}

/** Rounded to cents so the figure the user sees adds up. */
export function monthlyEquivalent(cost: RecurringCost): Money {
  return divideMoney(annualEquivalent(cost), 12);
}

export function summarise(
  lines: PurchaseLine[],
  recurring: RecurringCost[],
): FinancialSummary {
  const summary: FinancialSummary = { ...EMPTY_SUMMARY };

  for (const line of lines) {
    if (!statusCountsTowardCost(line.status)) continue;
    const total = lineTotal(line);
    if (statusIsCommitted(line.status)) {
      summary.committed += total;
    } else if (statusIsPlanned(line.status)) {
      summary.planned += total;
    } else {
      summary.considering += total;
    }
    summary.itemCount += 1;
  }

  for (const cost of recurring) {
    if (!cost.isActive || cost.cadence === CostCadence.oneTime) continue;
    summary.monthlyRecurring += monthlyEquivalent(cost);
    summary.annualRecurring += annualEquivalent(cost);
  }

  return summary;
}

/** Per-project breakdown, for the aggregate Costs screen. `""` is the general list. */
export function summariseByProject(
  lines: PurchaseLine[],
  recurring: RecurringCost[],
): Map<string, FinancialSummary> {
  const groupedLines = new Map<string, PurchaseLine[]>();
  const groupedCosts = new Map<string, RecurringCost[]>();

  for (const line of lines) {
    const key = line.projectId ?? '';
    groupedLines.set(key, [...(groupedLines.get(key) ?? []), line]);
  }
  for (const cost of recurring) {
    const key = cost.projectId ?? '';
    groupedCosts.set(key, [...(groupedCosts.get(key) ?? []), cost]);
  }

  const keys = new Set([...groupedLines.keys(), ...groupedCosts.keys()]);
  const result = new Map<string, FinancialSummary>();
  for (const key of keys) {
    result.set(key, summarise(groupedLines.get(key) ?? [], groupedCosts.get(key) ?? []));
  }
  return result;
}

/**
 * Spend expected to land inside a date range, based on target purchase dates.
 * Used by the "upcoming this month" figure.
 */
export function upcomingSpend(
  lines: PurchaseLine[],
  targetDates: Map<string, Date>,
  range: DateRange,
): Money {
  return lines
    .filter((line) => statusCountsTowardCost(line.status) && !statusIsCommitted(line.status))
    .filter((line) => {
      const date = targetDates.get(line.id);
      return date != null && rangeContains(range, date);
    })
    .reduce((sum, line) => sum + lineTotal(line), 0);
}
