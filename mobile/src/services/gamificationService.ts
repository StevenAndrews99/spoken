import type { SqlDatabase } from '@/db/adapter';
import {
  activitySince, ensureGamification, saveGamification, unlockAchievement,
} from '@/db/repositories/activity';
import { restDaysSince } from '@/db/repositories/planning';
import {
  ExperienceCalculator, awardExperience, experienceLevel,
  makeExperienceProfile, type XPAward,
} from '@/domain/gamification/experience';
import { calculateStreak, type DayRecord, type Streak } from '@/domain/gamification/streaks';
import { bandIsMeaningful } from '@/domain/signal/band';
import { addDays, startOfDay } from '@/domain/core/dates';

export interface ExperienceAward {
  amount: number;
  didLevelUp: boolean;
  newLevel: number;
  unlocked: string[];
}

const calculator = new ExperienceCalculator();

/**
 * Awards experience and unlocks anything newly earned.
 *
 * Note what never appears here: an award for creating something. An app that
 * rewards capture teaches people to manufacture busywork.
 */
export async function award(
  db: SqlDatabase,
  xp: XPAward,
  at: Date = new Date(),
): Promise<ExperienceAward> {
  const record = await ensureGamification(db);
  const amount = calculator.experience(xp);

  const before = makeExperienceProfile(record.totalExperience);
  const { profile, didLevelUp } = awardExperience(before, amount);
  await saveGamification(db, { totalExperience: profile.totalExperience });

  const unlocked = await checkAchievements(db, {
    level: experienceLevel(profile),
    currentStreak: record.currentStreak,
    bestStreak: record.bestStreak,
  });

  return { amount, didLevelUp, newLevel: experienceLevel(profile), unlocked };
}

export function previewExperience(xp: XPAward): number {
  return calculator.experience(xp);
}

/**
 * Rebuilds the streak from the activity trail.
 *
 * A day counts when meaningful work was completed. A day deliberately set
 * aside for rest protects the run without extending it - taking Sunday off must
 * never cost the user their streak.
 */
export async function refreshStreak(
  db: SqlDatabase,
  now: Date = new Date(),
  lookbackDays = 120,
): Promise<Streak> {
  const cutoff = addDays(startOfDay(now), -lookbackDays);
  const records = await activitySince(db, cutoff);

  const progressDays = new Set<number>();
  const restDays = new Set<number>();

  for (const record of records) {
    const day = startOfDay(record.occurredAt).getTime();
    if (record.isIntentionalTime) {
      restDays.add(day);
      continue;
    }
    const counts =
      (record.kind === 'taskCompleted' && bandIsMeaningful(record.signalBand)) ||
      record.kind === 'milestoneReached' ||
      record.kind === 'goalCompleted' ||
      record.kind === 'habitCompleted' ||
      record.kind === 'weeklyPlanCompleted' ||
      record.kind === 'weeklyReviewCompleted' ||
      record.kind === 'focusSessionCompleted';
    if (counts) progressDays.add(day);
  }

  // Days the user explicitly marked as rest also protect the run.
  for (const date of await restDaysSince(db, cutoff)) {
    restDays.add(startOfDay(date).getTime());
  }

  const days: DayRecord[] = [...new Set([...progressDays, ...restDays])].map((time) => ({
    date: new Date(time),
    hadMeaningfulProgress: progressDays.has(time),
    wasIntentionalTime: restDays.has(time),
  }));

  const streak = calculateStreak(days, now);
  const record = await ensureGamification(db);
  const lastMeaningful = progressDays.size > 0 ? new Date(Math.max(...progressDays)) : null;

  await saveGamification(db, {
    currentStreak: streak.current,
    bestStreak: Math.max(record.bestStreak, streak.best),
    protectedDays: streak.protectedDays,
    lastMeaningfulDay: lastMeaningful,
  });
  return streak;
}

/**
 * The things worth marking. Deliberately about consistency and depth rather
 * than volume - there is no badge for having created a hundred tasks.
 */
const CATALOG = [
  { key: 'level.5', title: 'Finding your rhythm', detail: 'Reached level 5.', symbol: 'figure.walk',
    earned: (s: { level: number }) => s.level >= 5 },
  { key: 'level.10', title: 'Hitting your stride', detail: 'Reached level 10.', symbol: 'figure.run',
    earned: (s: { level: number }) => s.level >= 10 },
  { key: 'streak.7', title: 'A full week', detail: 'Seven days of meaningful progress.', symbol: 'flame',
    earned: (s: { currentStreak: number }) => s.currentStreak >= 7 },
  { key: 'streak.30', title: 'A steady month', detail: 'Thirty days of meaningful progress.', symbol: 'flame.fill',
    earned: (s: { bestStreak: number }) => s.bestStreak >= 30 },
] as const;

async function checkAchievements(
  db: SqlDatabase,
  state: { level: number; currentStreak: number; bestStreak: number },
): Promise<string[]> {
  const unlocked: string[] = [];
  for (const definition of CATALOG) {
    if (!definition.earned(state)) continue;
    const isNew = await unlockAchievement(db, definition);
    if (isNew) unlocked.push(definition.title);
  }
  return unlocked;
}
