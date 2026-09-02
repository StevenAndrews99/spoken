import type { SqlDatabase } from '../adapter';
import { newId } from '../ids';
import { toPurchase, toRecurringCost, type Row } from '../mappers';
import type { Purchase, RecurringCostRecord } from '../models';
import type { PurchaseLine, RecurringCost } from '@/domain/purchasing/purchasing';

export async function allPurchases(db: SqlDatabase): Promise<Purchase[]> {
  const rows = await db.all<Row>('SELECT * FROM purchases ORDER BY status, created_at DESC');
  return rows.map(toPurchase);
}

export async function purchasesForProject(db: SqlDatabase, projectId: string): Promise<Purchase[]> {
  const rows = await db.all<Row>(
    'SELECT * FROM purchases WHERE project_id = ? ORDER BY status, created_at DESC',
    [projectId],
  );
  return rows.map(toPurchase);
}

export async function getPurchase(db: SqlDatabase, id: string): Promise<Purchase | null> {
  const row = await db.get<Row>('SELECT * FROM purchases WHERE id = ?', [id]);
  return row ? toPurchase(row) : null;
}

export interface PurchaseInput {
  name: string;
  detail?: string;
  vendor?: string;
  url?: string;
  /** Integer cents. */
  unitPrice?: number;
  quantity?: number;
  estimatedTax?: number;
  estimatedShipping?: number;
  status?: number;
  necessity?: number;
  targetPurchaseDate?: Date | null;
  notes?: string;
  projectId?: string | null;
}

export async function createPurchase(db: SqlDatabase, input: PurchaseInput): Promise<string> {
  const id = newId();
  await db.run(
    `INSERT INTO purchases
       (id, name, detail, vendor, url, unit_price, quantity, estimated_tax, estimated_shipping,
        status, necessity, target_purchase_date, notes, created_at, project_id)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id, input.name, input.detail ?? '', input.vendor ?? '', input.url ?? '',
      input.unitPrice ?? 0, input.quantity ?? 1, input.estimatedTax ?? 0,
      input.estimatedShipping ?? 0, input.status ?? 0, input.necessity ?? 0,
      input.targetPurchaseDate ? input.targetPurchaseDate.getTime() : null,
      input.notes ?? '', Date.now(), input.projectId ?? null,
    ],
  );
  return id;
}

/**
 * Writes only the fields supplied.
 *
 * It used to take a whole `PurchaseInput` and write every column, so nudging
 * one field meant restating the price, the vendor and the tax or silently
 * zeroing them. Anything absent from `changes` is left alone.
 */
export async function updatePurchase(
  db: SqlDatabase,
  id: string,
  changes: Partial<{
    name: string;
    detail: string;
    vendor: string;
    url: string;
    unitPrice: number;
    quantity: number;
    estimatedTax: number;
    estimatedShipping: number;
    status: number;
    necessity: number;
    targetPurchaseDate: Date | null;
    notes: string;
    projectId: string | null;
  }>,
): Promise<void> {
  const columns: Record<string, unknown> = {
    name: changes.name,
    detail: changes.detail,
    vendor: changes.vendor,
    url: changes.url,
    unit_price: changes.unitPrice,
    quantity: changes.quantity,
    estimated_tax: changes.estimatedTax,
    estimated_shipping: changes.estimatedShipping,
    status: changes.status,
    necessity: changes.necessity,
    target_purchase_date:
      'targetPurchaseDate' in changes
        ? (changes.targetPurchaseDate?.getTime() ?? null)
        : undefined,
    notes: changes.notes,
    project_id: 'projectId' in changes ? (changes.projectId ?? null) : undefined,
  };

  const assignments: string[] = [];
  const params: (string | number | null)[] = [];
  for (const [column, value] of Object.entries(columns)) {
    if (value === undefined) continue;
    assignments.push(`${column} = ?`);
    params.push(value as string | number | null);
  }
  if (assignments.length === 0) return;

  params.push(id);
  await db.run(`UPDATE purchases SET ${assignments.join(', ')} WHERE id = ?`, params);
}

export async function markPurchased(db: SqlDatabase, id: string, at: Date): Promise<void> {
  await db.run('UPDATE purchases SET status = 6, purchased_at = ? WHERE id = ?', [at.getTime(), id]);
}

export async function deletePurchase(db: SqlDatabase, id: string): Promise<void> {
  await db.run('DELETE FROM purchases WHERE id = ?', [id]);
}

export async function allRecurringCosts(db: SqlDatabase): Promise<RecurringCostRecord[]> {
  const rows = await db.all<Row>('SELECT * FROM recurring_costs ORDER BY name');
  return rows.map(toRecurringCost);
}

export async function createRecurringCost(
  db: SqlDatabase,
  input: { name: string; amount: number; cadence: number; projectId?: string | null },
): Promise<string> {
  const id = newId();
  await db.run(
    'INSERT INTO recurring_costs (id, name, amount, cadence, created_at, project_id) VALUES (?, ?, ?, ?, ?, ?)',
    [id, input.name, input.amount, input.cadence, Date.now(), input.projectId ?? null],
  );
  return id;
}

export async function deleteRecurringCost(db: SqlDatabase, id: string): Promise<void> {
  await db.run('DELETE FROM recurring_costs WHERE id = ?', [id]);
}

/** Adapts stored rows to the value types the pricing engine works with. */
export function toLine(purchase: Purchase): PurchaseLine {
  return {
    id: purchase.id,
    unitPrice: purchase.unitPrice,
    quantity: purchase.quantity,
    estimatedTax: purchase.estimatedTax,
    estimatedShipping: purchase.estimatedShipping,
    status: purchase.status,
    necessity: purchase.necessity,
    projectId: purchase.projectId,
  };
}

export function toCost(record: RecurringCostRecord): RecurringCost {
  return {
    id: record.id,
    amount: record.amount,
    cadence: record.cadence,
    isActive: record.isActive,
    projectId: record.projectId,
  };
}
