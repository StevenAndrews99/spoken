import { describe, expect, test } from 'vitest';
import { Priority } from '../core/priority';
import {
  ExperienceCalculator,
  LevelCurve,
  awardExperience,
  experienceForNextLevel,
  experienceIntoLevel,
  experienceLevel,
  levelProgress,
  makeExperienceProfile,
  makeTaskCompletion,
} from './experience';

describe('Experience and levels', () => {
  const calculator = new ExperienceCalculator();

  test('high-signal work pays far better than noise', () => {
    const noise = calculator.experience({
      type: 'taskCompleted',
      completion: makeTaskCompletion(10, { estimatedDuration: 20 * 60 }),
    });
    const signal = calculator.experience({
      type: 'taskCompleted',
      completion: makeTaskCompletion(90, { estimatedDuration: 20 * 60 }),
    });
    expect(signal).toBeGreaterThan(noise * 2);
  });

  test('clearing many trivial tasks does not beat one major milestone', () => {
    const trivial = calculator.experience({
      type: 'taskCompleted',
      completion: makeTaskCompletion(15, { estimatedDuration: 10 * 60 }),
    });
    const milestone = calculator.experience({
      type: 'milestoneReached',
      importance: Priority.high,
    });
    expect(milestone).toBeGreaterThan(trivial * 10);
  });

  test('planning and reviewing are rewarded', () => {
    expect(calculator.experience({ type: 'weeklyReviewCompleted' })).toBeGreaterThan(0);
    expect(calculator.experience({ type: 'weeklyPlanCompleted' })).toBeGreaterThan(0);
    expect(calculator.experience({ type: 'dailyPlanCompleted' })).toBeGreaterThan(0);
  });

  test('doing it on the day you planned earns a bonus', () => {
    const base = makeTaskCompletion(70, { estimatedDuration: 45 * 60 });
    const planned = { ...base, completedAsPlanned: true };
    expect(
      calculator.experience({ type: 'taskCompleted', completion: planned }),
    ).toBeGreaterThan(calculator.experience({ type: 'taskCompleted', completion: base }));
  });

  test('a long-delayed task still pays out', () => {
    const delayed = makeTaskCompletion(70, {
      estimatedDuration: 45 * 60,
      postponementCount: 6,
    });
    expect(
      calculator.experience({ type: 'taskCompleted', completion: delayed }),
    ).toBeGreaterThan(0);
  });

  test('every award is worth at least one point', () => {
    const award = calculator.experience({
      type: 'taskCompleted',
      completion: makeTaskCompletion(0, { estimatedDuration: 60 }),
    });
    expect(award).toBeGreaterThanOrEqual(1);
  });

  test('levels and their thresholds agree in both directions', () => {
    for (let level = 0; level <= 40; level += 1) {
      const threshold = LevelCurve.totalExperienceForLevel(level);
      expect(LevelCurve.levelForTotalExperience(threshold)).toBe(level);
      if (level > 0) {
        expect(LevelCurve.levelForTotalExperience(threshold - 1)).toBe(level - 1);
      }
    }
  });

  test('profile reports progress through the current level', () => {
    let profile = makeExperienceProfile(0);
    expect(experienceLevel(profile)).toBe(0);
    expect(experienceForNextLevel(profile)).toBe(100);

    const first = awardExperience(profile, 150);
    profile = first.profile;
    expect(first.didLevelUp).toBe(true);
    expect(experienceLevel(profile)).toBe(1);
    expect(experienceIntoLevel(profile)).toBe(50);
    expect(levelProgress(profile)).toBeGreaterThan(0);
    expect(levelProgress(profile)).toBeLessThan(1);

    expect(awardExperience(profile, 10).didLevelUp).toBe(false);
  });
});
