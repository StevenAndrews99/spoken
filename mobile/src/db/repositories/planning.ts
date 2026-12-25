import type { SqlDatabase } from '../adapter';
import { newId } from '../ids';
import {
  toCapture, toDailyPlan, toDailyPlanEntry, toTimeBlock,
  toWeeklyPlan, toWeeklyPlanEntry, toWeeklyReview, type Row,
} from '../mappers';
import type {
  Capture, CaptureKind, DailyPlan, DailyPlanEntry, PlanSlot, TimeBlock,
  WeeklyEntryKind, WeeklyPlan, WeeklyPlanEntry, WeeklyReview, WeeklyReviewSnapshot,
} from '../models';
import { startOfDay, startOfWeek, type DateRange } from '@/domain/core/dates';

// MARK: - Capture

export async function unprocessedCaptures(db: SqlDatabase): Promise<Capture[]> {
  const rows = await db.all<Row>(
    'SELECT * FROM captures WHERE processed_at IS NULL ORDER BY created_at DESC',
  );
  return rows.map(toCapture);
}

export async function createCapture(
  db: SqlDatabase,
  text: string,
  kind: CaptureKind = 'unsorted',
): Promise<string> {
  const id = newId();
  await db.run('INSERT INTO captures (id, text, kind, created_at) VALUES (?, ?, ?, ?)', [
    id, text, kind, Date.now(),
  ]);
  return id;
}

export async function markCaptureProcessed(
  db: SqlDatabase,
  id: string,
  kind: CaptureKind,
  resultId: string | null,
): Promise<void> {
  await db.run('UPDATE captures SET processed_at = ?, kind = ?, result_id = ? WHERE id = ?', [
    Date.now(), kind, resultId, id,
  ]);
}

export async function deleteCapture(db: SqlDatabase, id: string): Promise<void> {
  await db.run('DELETE FROM captures WHERE id = ?', [id]);
}

// MARK: - Daily plans

export async function dailyPlanFor(
  db: SqlDatabase,
  date: Date,
  createIfMissing = false,
): Promise<DailyPlan | null> {
  const day = startOfDay(date).getTime();
  const row = await db.get<Row>('SELECT * FROM daily_plans WHERE date = ?', [day]);
  if (row) return toDailyPlan(row);
  if (!createIfMissing) return null;

  await db.run('INSERT INTO daily_plans (id, date, created_at) VALUES (?, ?, ?)', [
    newId(), day, Date.now(),
  ]);
  const created = await db.get<Row>('SELECT * FROM daily_plans WHERE date = ?', [day]);
  return created ? toDailyPlan(created) : null;
}

export async function dailyPlanEntries(db: SqlDatabase, planId: string): Promise<DailyPlanEntry[]> {
  const rows = await db.all<Row>(
    'SELECT * FROM daily_plan_entries WHERE plan_id = ? ORDER BY sort_order', [planId],
  );
  return rows.map(toDailyPlanEntry);
}

export async function setDailyPlanSlot(
  db: SqlDatabase,
  planId: string,
  slot: PlanSlot,
  taskIds: string[],
): Promise<void> {
  await db.run('DELETE FROM daily_plan_entries WHERE plan_id = ? AND slot = ?', [planId, slot]);
  for (const [index, taskId] of taskIds.entries()) {
    await db.run(
      'INSERT INTO daily_plan_entries (id, plan_id, task_id, slot, sort_order) VALUES (?, ?, ?, ?, ?)',
      [newId(), planId, taskId, slot, index],
    );
  }
}

export async function updateDailyPlan(
  db: SqlDatabase,
  id: string,
  changes: { intention?: string; completedAt?: Date | null; isRestDay?: boolean },
): Promise<void> {
  const current = await db.get<Row>('SELECT * FROM daily_plans WHERE id = ?', [id]);
  if (!current) return;
  await db.run(
    'UPDATE daily_plans SET intention = ?, completed_at = ?, is_rest_day = ? WHERE id = ?',
    [
      changes.intention ?? String(current.intention ?? ''),
      changes.completedAt === undefined
        ? (current.completed_at as number | null)
        : (changes.completedAt?.getTime() ?? null),
      changes.isRestDay === undefined ? (current.is_rest_day as number) : changes.isRestDay ? 1 : 0,
      id,
    ],
  );
}

export async function restDaysSince(db: SqlDatabase, since: Date): Promise<Date[]> {
  const rows = await db.all<{ date: number }>(
    'SELECT date FROM daily_plans WHERE is_rest_day = 1 AND date >= ?', [since.getTime()],
  );
  return rows.map((row) => new Date(row.date));
}

// MARK: - Weekly plans

export async function weeklyPlanFor(
  db: SqlDatabase,
  date: Date,
  weekStartsOn: number,
  createIfMissing = false,
): Promise<WeeklyPlan | null> {
  const start = startOfWeek(date, weekStartsOn).getTime();
  const row = await db.get<Row>('SELECT * FROM weekly_plans WHERE week_start = ?', [start]);
  if (row) return toWeeklyPlan(row);
  if (!createIfMissing) return null;

  await db.run('INSERT INTO weekly_plans (id, week_start, created_at) VALUES (?, ?, ?)', [
    newId(), start, Date.now(),
  ]);
  const created = await db.get<Row>('SELECT * FROM weekly_plans WHERE week_start = ?', [start]);
  return created ? toWeeklyPlan(created) : null;
}

export async function weeklyPlanEntries(db: SqlDatabase, planId: string): Promise<WeeklyPlanEntry[]> {
  const rows = await db.all<Row>(
    'SELECT * FROM weekly_plan_entries WHERE plan_id = ? ORDER BY sort_order', [planId],
  );
  return rows.map(toWeeklyPlanEntry);
}

export async function replaceWeeklyPlanEntries(
  db: SqlDatabase,
  planId: string,
  entries: { title: string; kind: WeeklyEntryKind; projectId?: string | null }[],
): Promise<void> {
  await db.run('DELETE FROM weekly_plan_entries WHERE plan_id = ?', [planId]);
  for (const [index, entry] of entries.entries()) {
    await db.run(
      'INSERT INTO weekly_plan_entries (id, plan_id, title, kind, sort_order, project_id) VALUES (?, ?, ?, ?, ?, ?)',
      [newId(), planId, entry.title, entry.kind, index, entry.projectId ?? null],
    );
  }
}

export async function completeWeeklyPlan(
  db: SqlDatabase,
  id: string,
  intention: string,
  at: Date,
): Promise<void> {
  await db.run('UPDATE weekly_plans SET intention = ?, completed_at = ? WHERE id = ?', [
    intention, at.getTime(), id,
  ]);
}

// MARK: - Weekly reviews

export async function weeklyReviewFor(
  db: SqlDatabase,
  date: Date,
  weekStartsOn: number,
  createIfMissing = false,
): Promise<WeeklyReview | null> {
  const start = startOfWeek(date, weekStartsOn).getTime();
  const row = await db.get<Row>('SELECT * FROM weekly_reviews WHERE week_start = ?', [start]);
  if (row) return toWeeklyReview(row);
  if (!createIfMissing) return null;

  await db.run('INSERT INTO weekly_reviews (id, week_start, created_at) VALUES (?, ?, ?)', [
    newId(), start, Date.now(),
  ]);
  const created = await db.get<Row>('SELECT * FROM weekly_reviews WHERE week_start = ?', [start]);
  return created ? toWeeklyReview(created) : null;
}

export async function completeWeeklyReview(
  db: SqlDatabase,
  id: string,
  snapshot: WeeklyReviewSnapshot,
  at: Date,
): Promise<void> {
  await db.run('UPDATE weekly_reviews SET snapshot = ?, completed_at = ? WHERE id = ?', [
    JSON.stringify(snapshot), at.getTime(), id,
  ]);
}

export async function saveReviewAnswer(
  db: SqlDatabase,
  reviewId: string,
  prompt: string,
  text: string,
): Promise<void> {
  const existing = await db.get<{ id: string }>(
    'SELECT id FROM review_answers WHERE review_id = ? AND prompt = ?', [reviewId, prompt],
  );
  if (existing) {
    await db.run('UPDATE review_answers SET text = ? WHERE id = ?', [text, existing.id]);
    return;
  }
  await db.run(
    'INSERT INTO review_answers (id, review_id, prompt, text, created_at) VALUES (?, ?, ?, ?, ?)',
    [newId(), reviewId, prompt, text, Date.now()],
  );
}

export async function reviewAnswers(
  db: SqlDatabase,
  reviewId: string,
): Promise<Record<string, string>> {
  const rows = await db.all<{ prompt: string; text: string }>(
    'SELECT prompt, text FROM review_answers WHERE review_id = ?', [reviewId],
  );
  return Object.fromEntries(rows.map((row) => [row.prompt, row.text]));
}

// MARK: - Time blocks

export async function timeBlocksIn(db: SqlDatabase, range: DateRange): Promise<TimeBlock[]> {
  const rows = await db.all<Row>(
    'SELECT * FROM time_blocks WHERE start_date >= ? AND start_date < ? ORDER BY start_date',
    [range.start.getTime(), range.end.getTime()],
  );
  return rows.map(toTimeBlock);
}

export async function createTimeBlock(
  db: SqlDatabase,
  input: {
    title: string; startDate: Date; endDate: Date; kind?: string;
    taskId?: string | null; projectId?: string | null; calendarEventId?: string | null;
  },
): Promise<string> {
  const id = newId();
  await db.run(
    `INSERT INTO time_blocks (id, title, start_date, end_date, kind, created_at, task_id, project_id, calendar_event_id)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id, input.title, input.startDate.getTime(), input.endDate.getTime(),
      input.kind ?? 'focus', Date.now(),
      input.taskId ?? null, input.projectId ?? null, input.calendarEventId ?? null,
    ],
  );
  return id;
}

export async function deleteTimeBlock(db: SqlDatabase, id: string): Promise<void> {
  await db.run('DELETE FROM time_blocks WHERE id = ?', [id]);
}
