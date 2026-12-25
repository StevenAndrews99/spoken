import type { SqlDatabase } from '@/db/adapter';
import { activityForProject } from '@/db/repositories/activity';
import { allProjects, updateProjectMomentum } from '@/db/repositories/catalog';
import { tasksForProject } from '@/db/repositories/tasks';
import { projectStatusIsOpen, type Project } from '@/db/models';
import { MomentumEngine } from '@/domain/momentum/engine';
import type { MomentumEvent, MomentumResult } from '@/domain/momentum/momentum';
import { SignalBand } from '@/domain/signal/band';
import { taskStatusIsOpen } from '@/db/models';

const engine = new MomentumEngine();
const WINDOW_DAYS = 14;

/** Reads a project's activity trail and works out whether it is really moving. */
export async function evaluateMomentum(
  db: SqlDatabase,
  project: Project,
  now: Date = new Date(),
): Promise<MomentumResult> {
  // Two windows are needed for the trend, so look back twice as far.
  const cutoff = new Date(now.getTime() - WINDOW_DAYS * 2 * 86_400_000);
  const records = await activityForProject(db, project.id, cutoff);
  const tasks = await tasksForProject(db, project.id);

  const events: MomentumEvent[] = [];
  for (const record of records) {
    switch (record.kind) {
      case 'taskCompleted':
        events.push({ date: record.occurredAt, kind: { type: 'taskCompleted', signalScore: record.signalScore } });
        break;
      case 'milestoneReached':
        events.push({ date: record.occurredAt, kind: { type: 'milestoneReached', importance: record.priority } });
        break;
      case 'kpiRecorded':
        // Only movement in the right direction counts as momentum.
        if (record.progressDelta > 0) {
          events.push({ date: record.occurredAt, kind: { type: 'kpiProgressed', normalizedDelta: record.progressDelta } });
        }
        break;
      case 'focusSessionCompleted':
        events.push({ date: record.occurredAt, kind: { type: 'focusSession', minutes: record.duration / 60 } });
        break;
      default:
        break;
    }
  }

  // Important work sitting untouched. This is what separates "quiet because it
  // is finished" from "quiet because it is stuck".
  const stalledTaskCount = tasks.filter((task) => {
    if (!taskStatusIsOpen(task.status) || task.signalBand < SignalBand.high) return false;
    const lastTouched = task.lastPostponedAt ?? task.createdAt;
    return now.getTime() - lastTouched.getTime() > 14 * 86_400_000;
  }).length;

  return engine.evaluate(
    { events, windowDays: WINDOW_DAYS, stalledTaskCount, targetDate: project.targetDate },
    now,
  );
}

/** Recomputes and caches momentum so lists never recompute a rolling window. */
export async function refreshMomentum(
  db: SqlDatabase,
  project: Project,
  now: Date = new Date(),
): Promise<MomentumResult> {
  const result = await evaluateMomentum(db, project, now);
  await updateProjectMomentum(db, project.id, result.score, result.state, now);
  return result;
}

export async function refreshAllMomentum(db: SqlDatabase, now: Date = new Date()): Promise<void> {
  for (const project of await allProjects(db)) {
    if (!projectStatusIsOpen(project.status)) continue;
    await refreshMomentum(db, project, now);
  }
}
