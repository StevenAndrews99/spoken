import { beforeEach, describe, expect, test } from 'vitest';
import type { SqlDatabase } from '@/db/adapter';
import { openTestDatabase } from '@/db/nodeDatabase';
import { activitySince, ensureGamification } from '@/db/repositories/activity';
import {
  createGoal, createMilestone, createProject, createRole, ensureProfile, getProject,
} from '@/db/repositories/catalog';
import { addDependency, allTasks, createTask, getTask, loadTaskViews } from '@/db/repositories/tasks';
import { Priority } from '@/domain/core/priority';
import { SignalBand } from '@/domain/signal/band';
import { MomentumState } from '@/domain/momentum/momentum';
import { makeRecurrenceRule, RecurrenceFrequency } from '@/domain/recurrence/recurrenceRule';
import { addDays } from '@/domain/core/dates';
import { refreshAllSignals, selectTodaysSignal } from './signalService';
import { completeTask, postponeTask, addTask } from './taskService';
import { evaluateMomentum } from './momentumService';

let db: SqlDatabase;
const now = new Date(2026, 4, 12, 10, 0, 0);

beforeEach(async () => {
  db = await openTestDatabase();
  await ensureProfile(db);
});

describe('Task completion', () => {
  test('completing a task logs activity, awards experience and updates the streak', async () => {
    const projectId = await createProject(db, { name: 'HoneyDue', priority: Priority.critical });
    const task = await addTask(db, {
      title: 'Complete the authentication flow',
      importance: Priority.critical,
      dueDate: addDays(now, 2),
      estimatedDuration: 90 * 60,
      projectId,
    });

    const outcome = await completeTask(db, task.id, { at: now });

    expect(outcome.award.amount).toBeGreaterThan(0);

    const stored = await getTask(db, task.id);
    expect(stored?.status).toBe('completed');
    expect(stored?.completedAt).not.toBeNull();

    const records = await activitySince(db, addDays(now, -1));
    const completion = records.find((record) => record.kind === 'taskCompleted');
    expect(completion?.title).toBe('Complete the authentication flow');
    // Denormalised so the trail survives the project being deleted.
    expect(completion?.projectName).toBe('HoneyDue');

    const gamification = await ensureGamification(db);
    expect(gamification.totalExperience).toBeGreaterThan(0);
  });

  test('finishing a prerequisite unblocks what was waiting on it', async () => {
    const screenshots = await addTask(db, { title: 'Take App Store screenshots' });
    const publish = await addTask(db, { title: 'Submit for review', importance: Priority.critical });
    expect(await addDependency(db, publish.id, screenshots.id)).toBe(true);

    await refreshAllSignals(db, now);
    let views = await loadTaskViews(db, await allTasks(db));
    const blockedBefore = views.find((view) => view.id === publish.id);
    expect(blockedBefore?.isBlocked).toBe(true);
    const scoreWhileBlocked = blockedBefore?.signalScore ?? 0;

    await completeTask(db, screenshots.id, { at: now });

    views = await loadTaskViews(db, await allTasks(db));
    const after = views.find((view) => view.id === publish.id);
    expect(after?.isBlocked).toBe(false);
    expect(after?.signalScore).toBeGreaterThan(scoreWhileBlocked);
  });

  test('a dependency that would form a cycle is refused', async () => {
    const first = await addTask(db, { title: 'A' });
    const second = await addTask(db, { title: 'B' });

    expect(await addDependency(db, second.id, first.id)).toBe(true);
    expect(await addDependency(db, first.id, second.id)).toBe(false);
    expect(await addDependency(db, first.id, first.id)).toBe(false);
  });

  /** History has to outlive the thing it refers to. */
  test('deleting a project keeps its tasks and its history', async () => {
    const projectId = await createProject(db, { name: 'N3XUS' });
    const task = await addTask(db, { title: 'Finalise pricing', projectId });
    await completeTask(db, task.id, { at: now });

    await db.run('DELETE FROM projects WHERE id = ?', [projectId]);

    const stored = await getTask(db, task.id);
    expect(stored).not.toBeNull();
    expect(stored?.projectId).toBeNull();

    const records = await activitySince(db, addDays(now, -1));
    expect(records.find((r) => r.kind === 'taskCompleted')?.projectName).toBe('N3XUS');
  });

  /** A repeating task should not litter the list with finished copies. */
  test('a repeating task rolls forward instead of closing', async () => {
    const task = await addTask(db, { title: 'Water the plants', dueDate: new Date(2026, 4, 12) });
    await db.run('UPDATE tasks SET recurrence = ?, recurrence_start = ? WHERE id = ?', [
      JSON.stringify(makeRecurrenceRule(RecurrenceFrequency.daily, { interval: 3 })),
      new Date(2026, 4, 12).getTime(),
      task.id,
    ]);

    const outcome = await completeTask(db, task.id, { at: now });
    expect(outcome.didRecur).toBe(true);

    const stored = await getTask(db, task.id);
    expect(stored?.status).toBe('active');
    expect(stored?.dueDate).toEqual(new Date(2026, 4, 15));

    // The completion is still in the trail even though the task is open again.
    const records = await activitySince(db, addDays(now, -1));
    expect(records.filter((r) => r.kind === 'taskCompleted')).toHaveLength(1);
  });

  test('completing the last task before a milestone closes it', async () => {
    const projectId = await createProject(db, { name: 'HoneyDue' });
    await createMilestone(db, {
      title: 'MVP feature-complete',
      targetDate: addDays(now, 14),
      importance: Priority.critical,
      projectId,
    });
    const task = await addTask(db, { title: 'Last thing', projectId, dueDate: addDays(now, 3) });

    const outcome = await completeTask(db, task.id, { at: now });
    expect(outcome.milestoneReached).toBe('MVP feature-complete');
  });

  test('postponing increments the count and resurfaces the work', async () => {
    const task = await addTask(db, {
      title: 'Prototype NAS monitoring',
      importance: Priority.high,
      dueDate: addDays(now, 5),
    });
    await refreshAllSignals(db, now);
    const before = await getTask(db, task.id);

    await postponeTask(db, task.id, addDays(now, 5), now);
    await postponeTask(db, task.id, addDays(now, 5), now);
    await postponeTask(db, task.id, addDays(now, 5), now);

    const after = await getTask(db, task.id);
    expect(after?.postponementCount).toBe(3);
    // Staleness lifts it back up rather than letting it sink.
    expect(after?.signalScore).toBeGreaterThan(before?.signalScore ?? 0);
  });
});

describe('Signal and momentum through the database', () => {
  test('scores are written back and drive Today\'s Signal', async () => {
    const projectId = await createProject(db, { name: 'N3XUS', priority: Priority.critical });
    await addTask(db, {
      title: 'Finalise pricing',
      importance: Priority.critical,
      dueDate: addDays(now, 1),
      projectId,
      estimatedDuration: 60 * 60,
    });
    await addTask(db, { title: 'Tidy the desktop', importance: Priority.low, estimatedDuration: 20 * 60 });

    await refreshAllSignals(db, now);
    const tasks = await allTasks(db);

    const pricing = tasks.find((task) => task.title === 'Finalise pricing');
    const tidy = tasks.find((task) => task.title === 'Tidy the desktop');
    expect(pricing?.signalScore).toBeGreaterThan(tidy?.signalScore ?? 0);
    expect(pricing?.signalBand).toBeGreaterThanOrEqual(SignalBand.high);

    const selection = selectTodaysSignal(tasks, { now });
    expect(selection.picks[0]?.id).toBe(pricing?.id);
  });

  test('a project with no activity reads as dormant', async () => {
    const projectId = await createProject(db, { name: 'Quiet' });
    const project = await getProject(db, projectId);
    const result = await evaluateMomentum(db, project!, now);
    expect(result.state).toBe(MomentumState.dormant);
  });

  test('completing meaningful work moves a project off dormant', async () => {
    const projectId = await createProject(db, { name: 'Busy', priority: Priority.critical });
    for (let i = 0; i < 4; i += 1) {
      const task = await addTask(db, {
        title: `Real work ${i}`,
        importance: Priority.critical,
        dueDate: addDays(now, 1),
        projectId,
      });
      await completeTask(db, task.id, { at: addDays(now, -i) });
    }

    const project = await getProject(db, projectId);
    const result = await evaluateMomentum(db, project!, now);
    expect(result.state).not.toBe(MomentumState.dormant);
    expect(result.score).toBeGreaterThan(0);
  });

  test('a new task inherits its project\'s roles', async () => {
    const roleId = await createRole(db, { name: 'Entrepreneur' });
    const projectId = await createProject(db, { name: 'N3XUS', roleIds: [roleId] });
    const task = await createTask(db, { title: 'Call a lead', projectId });

    const views = await loadTaskViews(db, [task]);
    expect(views[0].roleIds).toEqual([roleId]);
  });

  test('a goal in reach nudges its work up', async () => {
    const nearlyDone = await createGoal(db, {
      title: 'Ship it', priority: Priority.high, targetValue: 10, currentValue: 9,
    });
    const barelyStarted = await createGoal(db, {
      title: 'Someday', priority: Priority.high, targetValue: 10, currentValue: 0,
    });
    const a = await addTask(db, { title: 'A', importance: Priority.high, goalId: nearlyDone });
    const b = await addTask(db, { title: 'B', importance: Priority.high, goalId: barelyStarted });

    await refreshAllSignals(db, now);
    const closing = await getTask(db, a.id);
    const starting = await getTask(db, b.id);
    expect(closing?.signalScore).toBeGreaterThan(starting?.signalScore ?? 0);
  });
});
