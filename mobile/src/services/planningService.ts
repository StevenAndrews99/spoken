import type { SqlDatabase } from '@/db/adapter';
import { recordActivity } from '@/db/repositories/activity';
import {
  completeWeeklyPlan as markWeeklyPlanComplete, completeWeeklyReview,
  dailyPlanEntries, dailyPlanFor, setDailyPlanSlot, timeBlocksIn,
  updateDailyPlan, weeklyPlanFor, weeklyReviewFor,
} from '@/db/repositories/planning';
import { emptySnapshot, isIntentionalKind, type WeeklyReviewSnapshot } from '@/db/models';
import { capacityReport, type BusyBlock, type CapacityReport } from '@/domain/planning/capacity';
import {
  daysIn, startOfDay, todayRange, weekContaining, workingWindow, type DateRange,
} from '@/domain/core/dates';
import { award, refreshStreak, type ExperienceAward } from './gamificationService';
import {
  countOf, effortByProject, experienceEarned, intentionalMinutes, meaningfulCompletions,
  minutesOf, personalWheelIn, repeatedlyPostponed, signalRatioIn, stalledProjects,
} from './progressService';
import { activityIn } from '@/db/repositories/activity';
import { mostNeglectedSpoke, wheelAlignmentScore } from '@/domain/analytics/personalWheel';

export interface WorkingHours {
  startHour: number;
  endHour: number;
}

/** How much of a day is genuinely free, given the calendar and working hours. */
export async function dayCapacity(
  db: SqlDatabase,
  date: Date,
  plannedDurations: number[],
  externalBusy: BusyBlock[],
  hours: WorkingHours,
): Promise<CapacityReport> {
  const range = todayRange(date);
  const blocks = await timeBlocksIn(db, range);
  const busy: BusyBlock[] = [
    ...blocks.map((block) => ({
      start: block.startDate,
      end: block.endDate,
      isIntentionalTime: isIntentionalKind(block.kind),
    })),
    ...externalBusy,
  ];

  const window = workingWindow(date, hours.startHour, hours.endHour);
  if (!window) {
    return { plannedDuration: 0, committedDuration: 0, availableDuration: 0, windowDuration: 0 };
  }
  return capacityReport(plannedDurations, busy, [{ start: window.start, end: window.end }]);
}

/** The same arithmetic across a whole week, for weekly planning. */
export async function weekCapacity(
  db: SqlDatabase,
  date: Date,
  plannedDurations: number[],
  externalBusy: BusyBlock[],
  hours: WorkingHours,
  weekStartsOn: number,
): Promise<CapacityReport> {
  const week = weekContaining(date, weekStartsOn);
  const windows = daysIn(week)
    .map((day) => workingWindow(day, hours.startHour, hours.endHour))
    .filter((window): window is DateRange => window != null)
    .map((window) => ({ start: window.start, end: window.end }));

  const blocks = await timeBlocksIn(db, week);
  const busy: BusyBlock[] = [
    ...blocks.map((block) => ({
      start: block.startDate,
      end: block.endDate,
      isIntentionalTime: isIntentionalKind(block.kind),
    })),
    ...externalBusy,
  ];

  return capacityReport(plannedDurations, busy, windows);
}

export async function completeDailyPlan(
  db: SqlDatabase,
  date: Date,
  intention: string,
  bigThreeIds: string[],
  at: Date = new Date(),
): Promise<ExperienceAward> {
  const plan = await dailyPlanFor(db, date, true);
  if (!plan) throw new Error('Daily plan could not be created');

  await setDailyPlanSlot(db, plan.id, 'bigThree', bigThreeIds);
  await updateDailyPlan(db, plan.id, { intention, completedAt: at });

  // Remember what each task was planned for, so "done when I said I would" can
  // be told apart from "done eventually".
  for (const id of bigThreeIds) {
    await db.run('UPDATE tasks SET planned_for_date = ? WHERE id = ?', [
      startOfDay(date).getTime(), id,
    ]);
  }

  const experience = await award(db, { type: 'dailyPlanCompleted' }, at);
  await recordActivity(db, {
    kind: 'dailyPlanCompleted',
    title: 'Planned the day',
    occurredAt: at,
    experience: experience.amount,
  });
  return experience;
}

/**
 * Marks a day as deliberately set aside.
 *
 * Protects the streak and keeps the day out of the Signal Ratio. Choosing to
 * rest is planning, not the absence of it.
 */
export async function markRestDay(
  db: SqlDatabase,
  date: Date,
  at: Date = new Date(),
): Promise<void> {
  const plan = await dailyPlanFor(db, date, true);
  if (!plan) return;

  await updateDailyPlan(db, plan.id, { isRestDay: true, completedAt: at });
  await recordActivity(db, {
    kind: 'intentionalTimeLogged',
    title: 'Rest day',
    occurredAt: startOfDay(date),
    isIntentionalTime: true,
  });
  await refreshStreak(db, at);
}

export async function completeWeeklyPlanning(
  db: SqlDatabase,
  date: Date,
  intention: string,
  weekStartsOn: number,
  at: Date = new Date(),
): Promise<ExperienceAward> {
  const plan = await weeklyPlanFor(db, date, weekStartsOn, true);
  if (!plan) throw new Error('Weekly plan could not be created');

  await markWeeklyPlanComplete(db, plan.id, intention, at);
  const experience = await award(db, { type: 'weeklyPlanCompleted' }, at);
  await recordActivity(db, {
    kind: 'weeklyPlanCompleted',
    title: 'Planned the week',
    occurredAt: at,
    experience: experience.amount,
  });
  return experience;
}

/**
 * Freezes the week's numbers so a review read months later still shows what
 * the user actually saw.
 */
export async function buildSnapshot(
  db: SqlDatabase,
  date: Date,
  weekStartsOn: number,
): Promise<WeeklyReviewSnapshot> {
  const week = weekContaining(date, weekStartsOn);
  const records = await activityIn(db, week);
  const completions = records.filter((record) => record.kind === 'taskCompleted');

  const ratio = await signalRatioIn(db, week);
  const wheel = await personalWheelIn(db, week);
  const neglected = mostNeglectedSpoke(wheel);

  const snapshot = emptySnapshot();
  snapshot.signalRatio = ratio.value;
  snapshot.meaningfulTasksCompleted = await meaningfulCompletions(db, week);
  snapshot.lowSignalTasksCompleted = completions.length - snapshot.meaningfulTasksCompleted;
  snapshot.tasksCompleted = completions.length;
  snapshot.focusMinutes = await minutesOf(db, 'focusSessionCompleted', week);
  snapshot.intentionalMinutes = await intentionalMinutes(db, week);
  snapshot.milestonesReached = await countOf(db, 'milestoneReached', week);
  snapshot.habitsCompleted = await countOf(db, 'habitCompleted', week);
  snapshot.purchasesMade = await countOf(db, 'purchaseMade', week);
  snapshot.experienceEarned = await experienceEarned(db, week);
  snapshot.goalsProgressed = new Set(records.map((r) => r.goalId).filter(Boolean)).size;
  snapshot.projectsProgressed = new Set(records.map((r) => r.projectId).filter(Boolean)).size;
  snapshot.wheelAlignment = wheelAlignmentScore(wheel);
  snapshot.mostNeglectedSpoke = neglected?.name ?? null;
  snapshot.stalledProjectNames = (await stalledProjects(db)).slice(0, 5).map((p) => p.name);
  snapshot.repeatedlyPostponedTitles = (await repeatedlyPostponed(db)).slice(0, 5).map((t) => t.title);

  const plan = await weeklyPlanFor(db, date, weekStartsOn);
  if (plan) {
    const entries = await dailyPlanEntries(db, plan.id).catch(() => []);
    snapshot.tasksPlanned = entries.length;
  }
  return snapshot;
}

export async function finishWeeklyReview(
  db: SqlDatabase,
  date: Date,
  weekStartsOn: number,
  at: Date = new Date(),
): Promise<{ award: ExperienceAward; snapshot: WeeklyReviewSnapshot }> {
  const review = await weeklyReviewFor(db, date, weekStartsOn, true);
  if (!review) throw new Error('Weekly review could not be created');

  const snapshot = await buildSnapshot(db, date, weekStartsOn);
  await completeWeeklyReview(db, review.id, snapshot, at);

  const experience = await award(db, { type: 'weeklyReviewCompleted' }, at);
  await recordActivity(db, {
    kind: 'weeklyReviewCompleted',
    title: 'Reviewed the week',
    occurredAt: at,
    experience: experience.amount,
  });
  return { award: experience, snapshot };
}

export { effortByProject };
