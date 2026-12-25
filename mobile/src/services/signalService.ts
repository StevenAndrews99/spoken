import type { SqlDatabase } from '@/db/adapter';
import { allGoals, allProjects, getProfile } from '@/db/repositories/catalog';
import { allTasks, loadTaskViews, updateTask } from '@/db/repositories/tasks';
import type { Task, TaskView } from '@/db/models';
import { taskStatusIsOpen } from '@/db/models';
import { SignalEngine } from '@/domain/signal/engine';
import type { SignalInput } from '@/domain/signal/input';
import type { SignalScore } from '@/domain/signal/score';
import { DEFAULT_SIGNAL_WEIGHTS, type SignalWeights } from '@/domain/signal/weights';
import {
  TodaysSignalSelector, type SignalCandidate, type TodaysSignal,
} from '@/domain/signal/todaysSignal';
import { SignalBand, bandNeedsReview } from '@/domain/signal/band';
import { startOfDay, addDays } from '@/domain/core/dates';

/**
 * Turns stored tasks into scored tasks.
 *
 * The only place that knows how a stored row maps onto the engine's input.
 * Screens read the cached score; nothing scores during a render, because that
 * would recompute on every frame and reorder lists under the user's finger.
 */
export async function loadWeights(db: SqlDatabase): Promise<SignalWeights> {
  const profile = await getProfile(db);
  if (!profile?.signalWeightsJson) return DEFAULT_SIGNAL_WEIGHTS;
  try {
    return { ...DEFAULT_SIGNAL_WEIGHTS, ...JSON.parse(profile.signalWeightsJson) };
  } catch {
    return DEFAULT_SIGNAL_WEIGHTS;
  }
}

export function buildSignalInput(
  view: TaskView,
  openTaskIds: Set<string>,
): SignalInput {
  return {
    importance: view.importance,
    dueDate: view.dueDate,
    isHardDeadline: view.isHardDeadline,
    estimatedDuration: view.estimatedDuration,
    unlocksCount: view.unlocksIds.filter((id) => openTaskIds.has(id)).length,
    isBlocked: view.isBlocked,
    othersAreWaiting: view.othersAreWaiting || view.status === 'waiting',
    postponementCount: view.postponementCount,
    createdAt: view.createdAt,
    project: view.project
      ? {
          priority: view.project.priority,
          isActive: view.project.status === 'active',
          targetDate: view.project.targetDate,
        }
      : null,
    goal: view.goal
      ? {
          priority: view.goal.priority,
          isActive: view.goal.status === 'active',
          targetDate: view.goal.targetDate,
          progress: goalProgress(view.goal.targetValue, view.goal.currentValue, view.goal.manualProgress),
        }
      : null,
    isSomeday: view.isSomeday,
    manualBand: view.manualSignalBand,
  };
}

function goalProgress(
  targetValue: number | null,
  currentValue: number | null,
  manualProgress: number | null,
): number {
  if (manualProgress != null) return Math.min(1, Math.max(0, manualProgress));
  if (targetValue != null && targetValue !== 0) {
    return Math.min(1, Math.max(0, (currentValue ?? 0) / targetValue));
  }
  return 0;
}

/**
 * Rescores every open task and writes the results back.
 *
 * Runs at launch and at day rollover as well as after edits: deadline pressure
 * changes with the calendar, not only with what the user does.
 */
export async function refreshAllSignals(
  db: SqlDatabase,
  now: Date = new Date(),
): Promise<Map<string, SignalScore>> {
  const weights = await loadWeights(db);
  const engine = new SignalEngine(weights);

  const tasks = await allTasks(db);
  const views = await loadTaskViews(db, tasks);
  const openIds = new Set(tasks.filter((t) => taskStatusIsOpen(t.status)).map((t) => t.id));

  const results = new Map<string, SignalScore>();
  await db.transaction(async () => {
    for (const view of views) {
      if (!taskStatusIsOpen(view.status)) continue;
      const score = engine.score(buildSignalInput(view, openIds), now);
      results.set(view.id, score);

      // Only write when something actually moved, so a rollover on a quiet day
      // does not rewrite every row.
      if (view.signalScore !== score.score || view.signalBand !== score.band) {
        await updateTask(db, view.id, {
          signalScore: score.score,
          signalBand: score.band,
          signalUpdatedAt: now,
        });
      }
    }
  });
  return results;
}

/** The three-to-five things worth doing today. */
export function selectTodaysSignal(
  tasks: Task[],
  options: { availableDuration?: number | null; now?: Date } = {},
): TodaysSignal {
  const now = options.now ?? new Date();
  const today = startOfDay(now);
  const tomorrow = addDays(today, 1);

  const candidates: SignalCandidate[] = tasks
    .filter((task) => taskStatusIsOpen(task.status) && !task.isSomeday)
    .map((task) => ({
      id: task.id,
      signal: {
        score: task.signalScore,
        band: task.signalBand,
        isOverridden: task.manualSignalBand != null,
        isBlocked: false,
        contributions: [],
      },
      estimatedDuration: task.estimatedDuration,
      projectId: task.projectId,
      isScheduledToday:
        task.scheduledStart != null &&
        task.scheduledStart >= today &&
        task.scheduledStart < tomorrow,
      isDueTodayOrOverdue: task.dueDate != null && task.dueDate < tomorrow,
      isBlocked: false,
    }));

  return new TodaysSignalSelector().select(candidates, options.availableDuration ?? null);
}

/** Work quietly piling up: the Noise Filter's input. */
export function lowSignalWork(tasks: Task[]): Task[] {
  return tasks
    .filter((task) => taskStatusIsOpen(task.status) && !task.isSomeday && bandNeedsReview(task.signalBand))
    .sort((a, b) => a.signalScore - b.signalScore);
}

/** Important work that keeps getting pushed. Surfaced gently, not scolded. */
export function stalledImportantWork(tasks: Task[], now: Date = new Date()): Task[] {
  return tasks.filter((task) => {
    if (!taskStatusIsOpen(task.status) || task.signalBand < SignalBand.high) return false;
    if (task.postponementCount >= 3) return true;
    const lastTouched = task.lastPostponedAt ?? task.createdAt;
    return now.getTime() - lastTouched.getTime() > 14 * 86_400_000;
  });
}
