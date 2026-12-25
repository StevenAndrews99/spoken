import type { SqlDatabase } from '@/db/adapter';
import { recordActivity } from '@/db/repositories/activity';
import { completeMilestone, getProject, milestonesFor } from '@/db/repositories/catalog';
import {
  createTask, deleteTask, getTask, loadTaskViews, updateTask,
  type NewTaskInput,
} from '@/db/repositories/tasks';
import { taskStatusIsOpen, type Task, type TaskView } from '@/db/models';
import { nextOccurrence } from '@/domain/recurrence/recurrenceRule';
import { isSameDay, startOfDay } from '@/domain/core/dates';
import { refreshAllSignals } from './signalService';
import { refreshMomentum } from './momentumService';
import { award, refreshStreak, type ExperienceAward } from './gamificationService';

/** What happened when a task was completed, so the view can respond once. */
export interface TaskCompletionOutcome {
  award: ExperienceAward;
  band: number;
  didRecur: boolean;
  milestoneReached: string | null;
}

export async function addTask(db: SqlDatabase, input: NewTaskInput): Promise<Task> {
  const task = await createTask(db, input);
  await refreshAllSignals(db);
  const refreshed = await getTask(db, task.id);
  return refreshed ?? task;
}

/**
 * Completing a task is not a one-line state change.
 *
 * It logs activity, awards experience, unblocks dependents, moves project
 * momentum, advances a recurrence and may close a milestone. Keeping that
 * sequence here means no screen has to remember it, and it runs the same way
 * whether completion came from a list, a focus session or a shortcut.
 */
export async function completeTask(
  db: SqlDatabase,
  taskId: string,
  options: { at?: Date; actualDuration?: number | null } = {},
): Promise<TaskCompletionOutcome> {
  const at = options.at ?? new Date();
  const task = await getTask(db, taskId);
  if (!task) throw new Error(`No task with id ${taskId}`);

  const views = await loadTaskViews(db, [task]);
  const view = views[0];

  // Score at the moment of completion, before recurrence moves the dates.
  const band = task.signalBand;
  const scoreAtCompletion = task.signalScore;
  const duration = options.actualDuration ?? task.actualDuration ?? task.estimatedDuration ?? 30 * 60;

  await updateTask(db, taskId, {
    status: 'completed',
    completedAt: at,
    actualDuration: options.actualDuration ?? task.actualDuration ?? null,
  });

  const completedAsPlanned =
    task.plannedForDate != null && isSameDay(task.plannedForDate, at);

  const experience = await award(
    db,
    {
      type: 'taskCompleted',
      completion: {
        signalScore: scoreAtCompletion,
        estimatedDuration: task.estimatedDuration,
        goalPriority: view?.goal?.priority ?? null,
        completedAsPlanned,
        postponementCount: task.postponementCount,
      },
    },
    at,
  );

  await recordActivity(db, {
    kind: 'taskCompleted',
    title: task.title,
    occurredAt: at,
    duration,
    signalScore: scoreAtCompletion,
    signalBand: band,
    experience: experience.amount,
    taskId: task.id,
    projectId: task.projectId,
    goalId: task.goalId,
    projectName: view?.project?.name ?? '',
    colorToken: view?.project?.colorToken ?? 'slate',
    spokeIds: [...(view?.roleIds ?? []), ...(view?.areaIds ?? [])],
  });

  const milestoneReached = await closeMilestoneIfFinished(db, task, at);
  const didRecur = await advanceRecurrence(db, task, at);

  // Anything this was holding up may now be actionable, and the project's
  // momentum has moved.
  await refreshAllSignals(db, at);
  if (task.projectId) {
    const project = await getProject(db, task.projectId);
    if (project) await refreshMomentum(db, project, at);
  }
  await refreshStreak(db, at);

  return { award: experience, band, didRecur, milestoneReached };
}

export async function reopenTask(db: SqlDatabase, taskId: string): Promise<void> {
  await updateTask(db, taskId, { status: 'active', completedAt: null });
  await refreshAllSignals(db);
}

/**
 * Pushes a task to a new date and remembers that it was pushed.
 *
 * The count feeds the staleness factor, which is how repeatedly-deferred work
 * climbs back up rather than quietly sinking.
 */
export async function postponeTask(
  db: SqlDatabase,
  taskId: string,
  to: Date | null,
  now: Date = new Date(),
): Promise<void> {
  const task = await getTask(db, taskId);
  if (!task) return;

  await updateTask(db, taskId, {
    postponementCount: task.postponementCount + 1,
    lastPostponedAt: now,
    dueDate: to,
  });
  await recordActivity(db, {
    kind: 'taskPostponed',
    title: task.title,
    occurredAt: now,
    signalScore: task.signalScore,
    signalBand: task.signalBand,
    taskId: task.id,
    projectId: task.projectId,
  });
  await refreshAllSignals(db, now);
}

export async function scheduleTask(
  db: SqlDatabase,
  taskId: string,
  start: Date,
  durationSeconds?: number,
): Promise<void> {
  const task = await getTask(db, taskId);
  if (!task) return;
  const length = durationSeconds ?? task.estimatedDuration ?? 30 * 60;

  await updateTask(db, taskId, {
    scheduledStart: start,
    scheduledEnd: new Date(start.getTime() + length * 1000),
    plannedForDate: startOfDay(start),
    status: task.status === 'inbox' ? 'active' : task.status,
  });
  await refreshAllSignals(db);
}

/**
 * Sends a task to Someday. Not a deletion and not a judgement - it stops
 * competing for attention until the user asks for it back.
 */
export async function moveToSomeday(db: SqlDatabase, taskId: string): Promise<void> {
  await updateTask(db, taskId, {
    isSomeday: true,
    dueDate: null,
    scheduledStart: null,
    scheduledEnd: null,
  });
  await refreshAllSignals(db);
}

export async function restoreFromSomeday(db: SqlDatabase, taskId: string): Promise<void> {
  await updateTask(db, taskId, { isSomeday: false, status: 'active' });
  await refreshAllSignals(db);
}

export async function removeTask(db: SqlDatabase, taskId: string): Promise<void> {
  await deleteTask(db, taskId);
  await refreshAllSignals(db);
}

export async function setManualBand(
  db: SqlDatabase,
  taskId: string,
  band: number | null,
): Promise<void> {
  await updateTask(db, taskId, { manualSignalBand: band as never });
  await refreshAllSignals(db);
}

/**
 * Moves a repeating task to its next occurrence instead of closing it.
 *
 * The completion is already in the activity log, so history survives while the
 * task list stays free of hundreds of finished copies.
 */
async function advanceRecurrence(db: SqlDatabase, task: Task, at: Date): Promise<boolean> {
  if (!task.recurrence) return false;

  const anchor = task.recurrenceStart ?? task.dueDate ?? task.createdAt;
  const next = nextOccurrence(task.recurrence, anchor, task.dueDate ?? at, { completedAt: at });
  if (!next) return false;

  const previousDue = task.dueDate;
  const shift =
    previousDue != null && task.scheduledStart != null
      ? next.getTime() - previousDue.getTime()
      : null;

  await updateTask(db, task.id, {
    status: 'active',
    completedAt: null,
    dueDate: next,
    postponementCount: 0,
    actualDuration: null,
    // Keep the time of day, move the date by the same shift.
    scheduledStart: shift != null && task.scheduledStart
      ? new Date(task.scheduledStart.getTime() + shift)
      : null,
    scheduledEnd: shift != null && task.scheduledEnd
      ? new Date(task.scheduledEnd.getTime() + shift)
      : null,
  });
  await db.run('UPDATE subtasks SET is_complete = 0, completed_at = NULL WHERE task_id = ?', [task.id]);
  return true;
}

/**
 * Closes a milestone when the last task standing between the user and it is
 * done.
 */
async function closeMilestoneIfFinished(
  db: SqlDatabase,
  task: Task,
  at: Date,
): Promise<string | null> {
  if (!task.projectId) return null;

  const milestones = await milestonesFor(db, { projectId: task.projectId });
  const next = milestones
    .filter((milestone) => milestone.completedAt == null && milestone.targetDate != null)
    .sort((a, b) => (a.targetDate?.getTime() ?? 0) - (b.targetDate?.getTime() ?? 0))[0];
  if (!next?.targetDate) return null;

  const rows = await db.all<{ status: string; due_date: number | null }>(
    'SELECT status, due_date FROM tasks WHERE project_id = ? AND status != ?',
    [task.projectId, 'archived'],
  );
  const relevant = rows.filter(
    (row) => row.due_date != null && row.due_date <= (next.targetDate as Date).getTime(),
  );
  if (relevant.length === 0 || !relevant.every((row) => row.status === 'completed')) return null;

  await completeMilestone(db, next.id, at);
  const experience = await award(db, { type: 'milestoneReached', importance: next.importance }, at);
  await recordActivity(db, {
    kind: 'milestoneReached',
    title: next.title,
    occurredAt: at,
    experience: experience.amount,
    priority: next.importance,
    projectId: task.projectId,
    milestoneId: next.id,
  });
  return next.title;
}

export type { TaskView };
