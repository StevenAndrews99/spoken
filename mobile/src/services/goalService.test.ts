import { beforeEach, describe, expect, test } from 'vitest';
import type { SqlDatabase } from '@/db/adapter';
import { openTestDatabase } from '@/db/nodeDatabase';
import { activitySince } from '@/db/repositories/activity';
import { createGoal, ensureProfile, getGoal } from '@/db/repositories/catalog';
import { goalProgress } from '@/db/models';
import { Priority } from '@/domain/core/priority';
import { addDays } from '@/domain/core/dates';
import { completeGoal, recordGoalProgress, reopenGoal } from './goalService';

let db: SqlDatabase;
const now = new Date(2026, 4, 12, 10, 0, 0);

beforeEach(async () => {
  db = await openTestDatabase();
  await ensureProfile(db);
});

describe('Goal progress', () => {
  test('a measured goal records the distance it actually travelled', async () => {
    const id = await createGoal(db, {
      title: 'Run 500 miles this year',
      targetValue: 500,
      currentValue: 100,
      unit: 'mi',
    });
    const goal = await getGoal(db, id);
    expect(goal).not.toBeNull();

    await recordGoalProgress(db, goal!, { currentValue: 200 }, now);

    const updated = await getGoal(db, id);
    expect(updated?.currentValue).toBe(200);
    expect(goalProgress(updated!)).toBeCloseTo(0.4);

    const records = await activitySince(db, addDays(now, -1));
    const progressed = records.filter((record) => record.kind === 'goalProgressed');
    expect(progressed).toHaveLength(1);
    expect(progressed[0].progressDelta).toBeCloseTo(0.2);
    expect(progressed[0].goalId).toBe(id);
  });

  test('an estimate overrides the arithmetic, because some goals only their owner can measure', async () => {
    const id = await createGoal(db, { title: 'Be a better listener' });
    const goal = await getGoal(db, id);

    await recordGoalProgress(db, goal!, { manualProgress: 0.75 }, now);

    expect(goalProgress((await getGoal(db, id))!)).toBeCloseTo(0.75);
  });

  test('a write that changes nothing does not manufacture an activity record', async () => {
    const id = await createGoal(db, { title: 'Ship the app', targetValue: 10, currentValue: 4 });
    const goal = await getGoal(db, id);

    await recordGoalProgress(db, goal!, { currentValue: 4 }, now);

    const records = await activitySince(db, addDays(now, -1));
    expect(records.filter((record) => record.kind === 'goalProgressed')).toHaveLength(0);
  });
});

describe('Goal completion', () => {
  test('reaching a goal awards experience and logs it once', async () => {
    const id = await createGoal(db, { title: 'Launch Spoken', priority: Priority.critical });
    const goal = await getGoal(db, id);

    const earned = await completeGoal(db, goal!, now);
    expect(earned.amount).toBeGreaterThan(0);

    const completed = await getGoal(db, id);
    expect(completed?.status).toBe('completed');
    expect(completed?.completedAt).not.toBeNull();
    expect(goalProgress(completed!)).toBe(1);

    const records = await activitySince(db, addDays(now, -1));
    const logged = records.filter((record) => record.kind === 'goalCompleted');
    expect(logged).toHaveLength(1);
    expect(logged[0].experience).toBe(earned.amount);
  });

  test('reopening clears the completion but never claws back the experience', async () => {
    const id = await createGoal(db, { title: 'Learn to sail' });
    const earned = await completeGoal(db, (await getGoal(db, id))!, now);

    await reopenGoal(db, id);

    const reopened = await getGoal(db, id);
    expect(reopened?.status).toBe('active');
    expect(reopened?.completedAt).toBeNull();

    const records = await activitySince(db, addDays(now, -1));
    const total = records.reduce((sum, record) => sum + record.experience, 0);
    expect(total).toBe(earned.amount);
  });
});
