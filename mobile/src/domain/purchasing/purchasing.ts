import type { Money } from './money';

/** Where a purchase sits between "I wonder" and "it arrived". */
export const PurchaseStatus = {
  idea: 0,
  researching: 1,
  saved: 2,
  planned: 3,
  readyToBuy: 4,
  ordered: 5,
  purchased: 6,
  canceled: 7,
} as const;

export type PurchaseStatus = (typeof PurchaseStatus)[keyof typeof PurchaseStatus];

export const ALL_PURCHASE_STATUSES: readonly PurchaseStatus[] = [
  PurchaseStatus.idea,
  PurchaseStatus.researching,
  PurchaseStatus.saved,
  PurchaseStatus.planned,
  PurchaseStatus.readyToBuy,
  PurchaseStatus.ordered,
  PurchaseStatus.purchased,
  PurchaseStatus.canceled,
];

export function purchaseStatusTitle(status: PurchaseStatus): string {
  switch (status) {
    case PurchaseStatus.idea:
      return 'Idea';
    case PurchaseStatus.researching:
      return 'Researching';
    case PurchaseStatus.saved:
      return 'Saved';
    case PurchaseStatus.planned:
      return 'Planned';
    case PurchaseStatus.readyToBuy:
      return 'Ready to buy';
    case PurchaseStatus.ordered:
      return 'Ordered';
    case PurchaseStatus.purchased:
      return 'Purchased';
    case PurchaseStatus.canceled:
      return 'Canceled';
  }
}

/** Money that has actually left, or is certain to. */
export function statusIsCommitted(status: PurchaseStatus): boolean {
  return status === PurchaseStatus.ordered || status === PurchaseStatus.purchased;
}

/** Firmly intended, not yet bought. */
export function statusIsPlanned(status: PurchaseStatus): boolean {
  return status === PurchaseStatus.planned || status === PurchaseStatus.readyToBuy;
}

/** Still just a possibility. */
export function statusIsConsidering(status: PurchaseStatus): boolean {
  return (
    status === PurchaseStatus.idea ||
    status === PurchaseStatus.researching ||
    status === PurchaseStatus.saved
  );
}

export function statusCountsTowardCost(status: PurchaseStatus): boolean {
  return status !== PurchaseStatus.canceled;
}

/**
 * Whether an item is genuinely required or simply wanted. Surfacing this makes
 * trimming a list far easier than a wall of undifferentiated prices.
 */
export const PurchaseNecessity = { wanted: 0, nice: 1, needed: 2 } as const;
export type PurchaseNecessity =
  (typeof PurchaseNecessity)[keyof typeof PurchaseNecessity];

export function necessityTitle(necessity: PurchaseNecessity): string {
  switch (necessity) {
    case PurchaseNecessity.wanted:
      return 'Wanted';
    case PurchaseNecessity.nice:
      return 'Nice to have';
    case PurchaseNecessity.needed:
      return 'Needed';
  }
}

/** One line on a purchase list. All amounts are in cents. */
export interface PurchaseLine {
  id: string;
  unitPrice: Money;
  quantity: number;
  estimatedTax: Money;
  estimatedShipping: Money;
  status: PurchaseStatus;
  necessity: PurchaseNecessity;
  projectId?: string | null;
}

export function makePurchaseLine(
  id: string,
  unitPrice: Money,
  overrides: Partial<Omit<PurchaseLine, 'id' | 'unitPrice'>> = {},
): PurchaseLine {
  return {
    id,
    unitPrice,
    quantity: 1,
    estimatedTax: 0,
    estimatedShipping: 0,
    status: PurchaseStatus.idea,
    necessity: PurchaseNecessity.wanted,
    projectId: null,
    ...overrides,
  };
}

export function lineSubtotal(line: PurchaseLine): Money {
  return line.unitPrice * Math.max(0, line.quantity);
}

export function lineTotal(line: PurchaseLine): Money {
  return lineSubtotal(line) + line.estimatedTax + line.estimatedShipping;
}

/** How often a cost recurs. */
export const CostCadence = {
  oneTime: 0,
  weekly: 1,
  monthly: 2,
  quarterly: 3,
  annual: 4,
} as const;

export type CostCadence = (typeof CostCadence)[keyof typeof CostCadence];

export function cadenceTitle(cadence: CostCadence): string {
  switch (cadence) {
    case CostCadence.oneTime:
      return 'One time';
    case CostCadence.weekly:
      return 'Weekly';
    case CostCadence.monthly:
      return 'Monthly';
    case CostCadence.quarterly:
      return 'Quarterly';
    case CostCadence.annual:
      return 'Annual';
  }
}

/** Times per year this cost lands. Weekly uses 52. */
export function occurrencesPerYear(cadence: CostCadence): number {
  switch (cadence) {
    case CostCadence.oneTime:
      return 0;
    case CostCadence.weekly:
      return 52;
    case CostCadence.monthly:
      return 12;
    case CostCadence.quarterly:
      return 4;
    case CostCadence.annual:
      return 1;
  }
}

export interface RecurringCost {
  id: string;
  amount: Money;
  cadence: CostCadence;
  isActive: boolean;
  projectId?: string | null;
}

export function makeRecurringCost(
  id: string,
  amount: Money,
  cadence: CostCadence,
  overrides: Partial<Omit<RecurringCost, 'id' | 'amount' | 'cadence'>> = {},
): RecurringCost {
  return { id, amount, cadence, isActive: true, projectId: null, ...overrides };
}
