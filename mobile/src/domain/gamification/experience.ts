import { diminishing, unit } from '../core/math';
import { priorityNormalized, type Priority } from '../core/priority';

export interface TaskCompletion {
  signalScore: number;
  /** Seconds. */
  estimatedDuration?: number | null;
  goalPriority?: Priority | null;
  /** Finished on the day it was planned for. */
  completedAsPlanned: boolean;
  postponementCount: number;
}

export function makeTaskCompletion(
  signalScore: number,
  overrides: Partial<Omit<TaskCompletion, 'signalScore'>> = {},
): TaskCompletion {
  return {
    signalScore,
    estimatedDuration: null,
    goalPriority: null,
    completedAsPlanned: false,
    postponementCount: 0,
    ...overrides,
  };
}

/**
 * What the user just did that deserves recognition.
 *
 * Note what is absent: there is no award for *creating* anything. Rewarding
 * capture would turn the app into a machine for manufacturing busywork.
 */
export type XPAward =
  | { type: 'taskCompleted'; completion: TaskCompletion }
  | { type: 'milestoneReached'; importance: Priority }
  | { type: 'goalCompleted'; importance: Priority }
  | { type: 'habitCompleted'; streakLength: number }
  | { type: 'dailyPlanCompleted' }
  | { type: 'weeklyPlanCompleted' }
  | { type: 'weeklyReviewCompleted' }
  | { type: 'focusSession'; minutes: number };

/**
 * Converts meaningful progress into experience points.
 *
 * Shape of the task award:
 * `XP = base x signal weight x difficulty x goal importance x completion factor`
 */
export class ExperienceCalculator {
  constructor(public taskBase = 10) {}

  experience(award: XPAward): number {
    switch (award.type) {
      case 'taskCompleted': {
        const c = award.completion;
        const value =
          this.taskBase *
          signalWeight(c.signalScore) *
          difficulty(c.estimatedDuration) *
          goalImportance(c.goalPriority) *
          completionFactor(c);
        return Math.max(1, Math.round(value));
      }
      case 'milestoneReached':
        return Math.round(80 + 120 * priorityNormalized(award.importance));
      case 'goalCompleted':
        return Math.round(250 + 350 * priorityNormalized(award.importance));
      case 'habitCompleted':
        // Consistency is worth something, but it plateaus quickly so long
        // streaks do not dwarf real progress.
        return Math.round(8 + 12 * diminishing(award.streakLength, 10));
      case 'dailyPlanCompleted':
        return 25;
      case 'weeklyPlanCompleted':
        return 80;
      case 'weeklyReviewCompleted':
        return 120;
      case 'focusSession':
        return Math.round(Math.min(60, (Math.max(0, award.minutes) / 25) * 12));
    }
  }
}

/** High-signal work pays far more than noise, which is the entire point. */
function signalWeight(score: number): number {
  return 0.3 + 1.7 * unit(score / 100);
}

function difficulty(duration: number | null | undefined): number {
  if (duration == null || duration <= 0) return 1;
  const minutes = duration / 60;
  if (minutes < 15) return 0.7;
  if (minutes < 30) return 0.9;
  if (minutes < 60) return 1;
  if (minutes < 120) return 1.3;
  return 1.6;
}

function goalImportance(priority: Priority | null | undefined): number {
  if (priority == null) return 1;
  return 1 + 0.5 * priorityNormalized(priority);
}

/**
 * Bonus for doing what you said you would. The penalty for a much-delayed
 * task is small on purpose - finishing it is still a good day.
 */
function completionFactor(completion: TaskCompletion): number {
  if (completion.completedAsPlanned) return 1.15;
  if (completion.postponementCount >= 3) return 0.9;
  return 1;
}

/**
 * Level thresholds. Total XP to reach level *l* is `50*l*(l+1)`, giving
 * 100, 300, 600, 1000, 1500 - quick early wins, then a curve that keeps its
 * meaning over a year of use.
 */
export const LevelCurve = {
  totalExperienceForLevel(level: number): number {
    if (level <= 0) return 0;
    return 50 * level * (level + 1);
  },

  levelForTotalExperience(xp: number): number {
    if (xp <= 0) return 0;
    const value = (-50 + Math.sqrt(2500 + 200 * xp)) / 100;
    return Math.max(0, Math.floor(value));
  },
};

export interface ExperienceProfile {
  totalExperience: number;
}

export function makeExperienceProfile(totalExperience = 0): ExperienceProfile {
  return { totalExperience: Math.max(0, totalExperience) };
}

export function experienceLevel(profile: ExperienceProfile): number {
  return LevelCurve.levelForTotalExperience(profile.totalExperience);
}

export function experienceAtLevelStart(profile: ExperienceProfile): number {
  return LevelCurve.totalExperienceForLevel(experienceLevel(profile));
}

export function experienceForNextLevel(profile: ExperienceProfile): number {
  return LevelCurve.totalExperienceForLevel(experienceLevel(profile) + 1);
}

export function experienceIntoLevel(profile: ExperienceProfile): number {
  return profile.totalExperience - experienceAtLevelStart(profile);
}

export function experienceRemaining(profile: ExperienceProfile): number {
  return Math.max(0, experienceForNextLevel(profile) - profile.totalExperience);
}

/** 0...1 through the current level. */
export function levelProgress(profile: ExperienceProfile): number {
  const span = experienceForNextLevel(profile) - experienceAtLevelStart(profile);
  if (span <= 0) return 0;
  return unit(experienceIntoLevel(profile) / span);
}

/** Adds experience and reports whether that crossed a level boundary. */
export function awardExperience(
  profile: ExperienceProfile,
  xp: number,
): { profile: ExperienceProfile; didLevelUp: boolean } {
  const before = experienceLevel(profile);
  const next = makeExperienceProfile(profile.totalExperience + xp);
  return { profile: next, didLevelUp: experienceLevel(next) > before };
}
