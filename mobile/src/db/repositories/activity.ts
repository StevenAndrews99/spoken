import type { SqlDatabase } from '../adapter';
import { newId } from '../ids';
import { toAchievement, toActivity, toGamification, type Row } from '../mappers';
import type { AchievementRecordInput, ActivityInput } from './types';
import type { Achievement, ActivityRecord, GamificationRecord } from '../models';
import type { DateRange } from '@/domain/core/dates';

/**
 * Appends to the trail everything else is derived from.
 *
 * Records carry denormalised copies of the title, project name and signal
 * score at the time. Deleting a project must not rewrite the history of what
 * the user actually did.
 */
export async function recordActivity(
  db: SqlDatabase,
  input: ActivityInput,
): Promise<ActivityRecord> {
  const id = newId();
  await db.run(
    `INSERT INTO activity
       (id, kind, occurred_at, title, project_name, color_token, signal_score, signal_band,
        duration, experience, priority, progress_delta, is_intentional,
        task_id, project_id, goal_id, kpi_id, milestone_id, spoke_ids)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      input.kind,
      (input.occurredAt ?? new Date()).getTime(),
      input.title,
      input.projectName ?? '',
      input.colorToken ?? 'slate',
      input.signalScore ?? 0,
      input.signalBand ?? 1,
      input.duration ?? 0,
      input.experience ?? 0,
      input.priority ?? 2,
      input.progressDelta ?? 0,
      input.isIntentionalTime ? 1 : 0,
      input.taskId ?? null,
      input.projectId ?? null,
      input.goalId ?? null,
      input.kpiId ?? null,
      input.milestoneId ?? null,
      (input.spokeIds ?? []).join(','),
    ],
  );

  const row = await db.get<Row>('SELECT * FROM activity WHERE id = ?', [id]);
  if (!row) throw new Error('Activity record disappeared immediately after being written');
  return toActivity(row);
}

export async function activityIn(db: SqlDatabase, range: DateRange): Promise<ActivityRecord[]> {
  const rows = await db.all<Row>(
    'SELECT * FROM activity WHERE occurred_at >= ? AND occurred_at < ? ORDER BY occurred_at DESC',
    [range.start.getTime(), range.end.getTime()],
  );
  return rows.map(toActivity);
}

export async function activitySince(db: SqlDatabase, date: Date): Promise<ActivityRecord[]> {
  const rows = await db.all<Row>(
    'SELECT * FROM activity WHERE occurred_at >= ? ORDER BY occurred_at DESC',
    [date.getTime()],
  );
  return rows.map(toActivity);
}

export async function activityForProject(
  db: SqlDatabase,
  projectId: string,
  since: Date,
): Promise<ActivityRecord[]> {
  const rows = await db.all<Row>(
    'SELECT * FROM activity WHERE project_id = ? AND occurred_at >= ? ORDER BY occurred_at DESC',
    [projectId, since.getTime()],
  );
  return rows.map(toActivity);
}

export async function recentActivity(db: SqlDatabase, limit = 40): Promise<ActivityRecord[]> {
  const rows = await db.all<Row>(
    'SELECT * FROM activity ORDER BY occurred_at DESC LIMIT ?',
    [limit],
  );
  return rows.map(toActivity);
}

// MARK: - Gamification

export async function ensureGamification(db: SqlDatabase): Promise<GamificationRecord> {
  const row = await db.get<Row>('SELECT * FROM gamification LIMIT 1');
  if (row) return toGamification(row);

  await db.run('INSERT INTO gamification (id, updated_at) VALUES (?, ?)', [newId(), Date.now()]);
  const created = await db.get<Row>('SELECT * FROM gamification LIMIT 1');
  if (!created) throw new Error('Gamification record could not be created');
  return toGamification(created);
}

export async function saveGamification(
  db: SqlDatabase,
  record: Partial<Omit<GamificationRecord, 'id'>>,
): Promise<void> {
  const current = await ensureGamification(db);
  await db.run(
    `UPDATE gamification
     SET total_experience = ?, current_streak = ?, best_streak = ?, protected_days = ?,
         last_meaningful_day = ?, updated_at = ?
     WHERE id = ?`,
    [
      record.totalExperience ?? current.totalExperience,
      record.currentStreak ?? current.currentStreak,
      record.bestStreak ?? current.bestStreak,
      record.protectedDays ?? current.protectedDays,
      (record.lastMeaningfulDay ?? current.lastMeaningfulDay)?.getTime() ?? null,
      Date.now(),
      current.id,
    ],
  );
}

export async function allAchievements(db: SqlDatabase): Promise<Achievement[]> {
  const rows = await db.all<Row>('SELECT * FROM achievements ORDER BY unlocked_at DESC');
  return rows.map(toAchievement);
}

/** Returns true when this unlocked something new, so the UI celebrates once. */
export async function unlockAchievement(
  db: SqlDatabase,
  input: AchievementRecordInput,
): Promise<boolean> {
  const existing = await db.get<Row>('SELECT id FROM achievements WHERE key = ?', [input.key]);
  if (existing) return false;

  await db.run(
    'INSERT INTO achievements (id, key, title, detail, symbol, unlocked_at) VALUES (?, ?, ?, ?, ?, ?)',
    [newId(), input.key, input.title, input.detail ?? '', input.symbol ?? 'trophy', Date.now()],
  );
  return true;
}
