import type { SqlDatabase } from '@/db/adapter';
import { activityIn } from '@/db/repositories/activity';
import { allAreas, allProjects, allRoles } from '@/db/repositories/catalog';
import { allTasks } from '@/db/repositories/tasks';
import { projectStatusIsOpen, taskStatusIsOpen, type ActivityKind, type Project, type Task } from '@/db/models';
import { MomentumState } from '@/domain/momentum/momentum';
import {
  buildPersonalWheel, type EffortAllocation, type PersonalWheel, type WheelIntention,
} from '@/domain/analytics/personalWheel';
import {
  EMPTY_SIGNAL_RATIO, signalRatio, type CompletedWork, type SignalRatio, type SignalRatioTrend,
} from '@/domain/analytics/signalRatio';
import { bandIsMeaningful } from '@/domain/signal/band';
import { recentWeeks, type DateRange } from '@/domain/core/dates';

/**
 * Everything the Progress screens and the weekly review read from.
 *
 * All of it is derived from the activity trail rather than from live task
 * state, so a week's numbers stay stable once the week is over.
 */
export async function signalRatioIn(db: SqlDatabase, range: DateRange): Promise<SignalRatio> {
  const records = await activityIn(db, range);
  const work: CompletedWork[] = records
    .filter((record) => record.kind === 'taskCompleted' || record.kind === 'intentionalTimeLogged')
    .map((record) => ({
      id: record.id,
      completedAt: record.occurredAt,
      band: record.signalBand,
      duration: record.duration,
      isIntentionalTime: record.isIntentionalTime,
    }));
  return signalRatio(work, range);
}

/** Current week, previous week and a four-week trend. */
export async function signalRatioTrend(
  db: SqlDatabase,
  now: Date,
  weekStartsOn: number,
): Promise<SignalRatioTrend> {
  const weeks = recentWeeks(4, now, weekStartsOn);
  const ratios: SignalRatio[] = [];
  for (const week of weeks) ratios.push(await signalRatioIn(db, week));

  return {
    current: ratios[ratios.length - 1] ?? EMPTY_SIGNAL_RATIO,
    previous: ratios.length >= 2 ? ratios[ratios.length - 2] : EMPTY_SIGNAL_RATIO,
    recent: ratios,
  };
}

/** Roles and areas the user chose to keep on their wheel. */
export async function wheelIntentions(db: SqlDatabase): Promise<WheelIntention[]> {
  const roles = await allRoles(db);
  const areas = await allAreas(db);
  return [
    ...roles
      .filter((role) => role.isOnWheel && !role.isArchived)
      .map<WheelIntention>((role) => ({ id: role.id, name: role.name, kind: 'role', weight: role.intendedWeight })),
    ...areas
      .filter((area) => area.isOnWheel && !area.isArchived)
      .map<WheelIntention>((area) => ({ id: area.id, name: area.name, kind: 'area', weight: area.intendedWeight })),
  ];
}

/** The colour each role and area wears elsewhere, so the wheel matches. */
export async function spokeColors(db: SqlDatabase): Promise<Record<string, string>> {
  const colors: Record<string, string> = {};
  for (const role of await allRoles(db)) colors[role.id] = role.colorToken;
  for (const area of await allAreas(db)) colors[area.id] = area.colorToken;
  return colors;
}

/**
 * Builds the wheel for a period.
 *
 * A task credited to two spokes splits its time between them rather than
 * counting twice, otherwise a heavily-tagged task would quietly inflate every
 * area it touches.
 */
export async function personalWheelIn(db: SqlDatabase, range: DateRange): Promise<PersonalWheel> {
  const intentions = await wheelIntentions(db);
  const records = await activityIn(db, range);

  const allocations: EffortAllocation[] = [];
  let intentionalEffort = 0;

  for (const record of records) {
    if (record.duration <= 0) continue;
    if (record.isIntentionalTime) intentionalEffort += record.duration;
    if (record.spokeIds.length === 0) continue;

    const share = record.duration / record.spokeIds.length;
    for (const spokeId of record.spokeIds) {
      allocations.push({ spokeId, duration: share });
    }
  }

  return buildPersonalWheel(intentions, allocations, intentionalEffort);
}

export interface ProjectEffort {
  name: string;
  colorToken: string;
  duration: number;
}

/** The honest answer to "where did my week actually go". */
export async function effortByProject(
  db: SqlDatabase,
  range: DateRange,
): Promise<ProjectEffort[]> {
  const totals = new Map<string, ProjectEffort>();
  for (const record of await activityIn(db, range)) {
    if (record.duration <= 0) continue;
    const name = record.projectName === '' ? 'Unassigned' : record.projectName;
    const existing = totals.get(name);
    totals.set(name, {
      name,
      colorToken: existing?.colorToken ?? record.colorToken,
      duration: (existing?.duration ?? 0) + record.duration,
    });
  }
  return [...totals.values()].sort((a, b) => b.duration - a.duration);
}

export async function countOf(
  db: SqlDatabase,
  kind: ActivityKind,
  range: DateRange,
): Promise<number> {
  return (await activityIn(db, range)).filter((record) => record.kind === kind).length;
}

export async function minutesOf(
  db: SqlDatabase,
  kind: ActivityKind,
  range: DateRange,
): Promise<number> {
  return (
    (await activityIn(db, range))
      .filter((record) => record.kind === kind)
      .reduce((sum, record) => sum + record.duration, 0) / 60
  );
}

export async function intentionalMinutes(db: SqlDatabase, range: DateRange): Promise<number> {
  return (
    (await activityIn(db, range))
      .filter((record) => record.isIntentionalTime)
      .reduce((sum, record) => sum + record.duration, 0) / 60
  );
}

export async function experienceEarned(db: SqlDatabase, range: DateRange): Promise<number> {
  return (await activityIn(db, range)).reduce((sum, record) => sum + record.experience, 0);
}

export async function meaningfulCompletions(db: SqlDatabase, range: DateRange): Promise<number> {
  return (await activityIn(db, range)).filter(
    (record) => record.kind === 'taskCompleted' && bandIsMeaningful(record.signalBand),
  ).length;
}

/** Projects that have gone quiet. Surfaced so stalled work gets a decision. */
export async function stalledProjects(db: SqlDatabase): Promise<Project[]> {
  return (await allProjects(db))
    .filter(
      (project) =>
        project.status === 'active' &&
        (project.momentumState === MomentumState.stalling ||
          project.momentumState === MomentumState.dormant),
    )
    .sort((a, b) => a.momentumScore - b.momentumScore);
}

/** Work the user keeps pushing. Named plainly, without reproach. */
export async function repeatedlyPostponed(db: SqlDatabase, minimum = 3): Promise<Task[]> {
  return (await allTasks(db))
    .filter((task) => taskStatusIsOpen(task.status) && task.postponementCount >= minimum)
    .sort((a, b) => b.postponementCount - a.postponementCount);
}

export { projectStatusIsOpen };
