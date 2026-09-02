import type { SqlDatabase } from '@/db/adapter';
import { recordActivity } from '@/db/repositories/activity';
import { getGoal, setGoalMeasurement, setGoalStatus } from '@/db/repositories/catalog';
import { goalProgress, type Goal } from '@/db/models';
import { award, type ExperienceAward } from './gamificationService';

/**
 * Moving a goal along.
 *
 * Progress is recorded as an activity with the delta attached, so the weekly
 * review can say how far something actually travelled rather than only whether
 * it was touched.
 */
export async function recordGoalProgress(
  db: SqlDatabase,
  goal: Goal,
  values: { currentValue?: number | null; manualProgress?: number | null },
  at: Date = new Date(),
): Promise<void> {
  const before = goalProgress(goal);
  await setGoalMeasurement(db, goal.id, values);

  const updated = await getGoal(db, goal.id);
  const delta = updated ? goalProgress(updated) - before : 0;
  if (delta === 0) return;

  await recordActivity(db, {
    kind: 'goalProgressed',
    occurredAt: at,
    title: goal.title,
    colorToken: goal.colorToken,
    priority: goal.priority,
    progressDelta: delta,
    goalId: goal.id,
  });
}

/**
 * Finishing a goal. The one place in the app that awards experience for
 * something other than a task, because reaching the outcome is the point.
 */
export async function completeGoal(
  db: SqlDatabase,
  goal: Goal,
  at: Date = new Date(),
): Promise<ExperienceAward> {
  await setGoalStatus(db, goal.id, 'completed', at);
  const earned = await award(db, { type: 'goalCompleted', importance: goal.priority }, at);

  await recordActivity(db, {
    kind: 'goalCompleted',
    occurredAt: at,
    title: goal.title,
    colorToken: goal.colorToken,
    priority: goal.priority,
    experience: earned.amount,
    goalId: goal.id,
  });

  return earned;
}

/** Reopening is not a failure and is never penalised: the XP already given stands. */
export async function reopenGoal(db: SqlDatabase, id: string): Promise<void> {
  await setGoalStatus(db, id, 'active');
}
