import { describe, expect, test } from 'vitest';
import { openTestDatabase } from '@/db/nodeDatabase';
import { ensureProfile } from '@/db/repositories/catalog';
import { allTasks, loadTaskViews } from '@/db/repositories/tasks';
import { allPurchases, allRecurringCosts, toCost, toLine } from '@/db/repositories/purchases';
import { allProjects } from '@/db/repositories/catalog';
import { seedSampleData } from './seedService';
import { personalWheelIn, signalRatioIn } from './progressService';
import { summarise, totalPotential } from '@/domain/purchasing/financials';
import { wheelHasData } from '@/domain/analytics/personalWheel';
import { weekContaining } from '@/domain/core/dates';
import { SignalBand } from '@/domain/signal/band';
import { dollars } from '@/domain/purchasing/money';

const now = new Date(2026, 4, 12, 10, 0, 0);

/**
 * Seeding exercises nearly every write path at once, so this doubles as a
 * broad smoke test of the schema and repositories.
 */
describe('Sample data', () => {
  test('seeds a store every screen can be judged against', async () => {
    const db = await openTestDatabase();
    await ensureProfile(db);
    await seedSampleData(db, now);

    const tasks = await allTasks(db);
    expect(tasks.length).toBeGreaterThan(10);

    // Scores were computed and written back, not left at zero.
    expect(tasks.some((task) => task.signalScore > 0)).toBe(true);
    expect(tasks.some((task) => task.signalBand >= SignalBand.high)).toBe(true);
    // And there is genuinely quiet work for the Noise Filter to act on.
    expect(tasks.some((task) => task.signalBand <= SignalBand.low)).toBe(true);

    const views = await loadTaskViews(db, tasks);
    const blocked = views.find((view) => view.title === 'Submit for App Store review');
    expect(blocked?.isBlocked).toBe(true);

    const projects = await allProjects(db);
    expect(projects.map((project) => project.name)).toContain('N3XUS');

    // A fortnight of history, so momentum and the wheel have something to show.
    const week = weekContaining(now, 1);
    const wheel = await personalWheelIn(db, week);
    expect(wheelHasData(wheel)).toBe(true);

    const ratio = await signalRatioIn(db, week);
    expect(ratio.value).not.toBeNull();

    const summary = summarise(
      (await allPurchases(db)).map(toLine),
      (await allRecurringCosts(db)).map(toCost),
    );
    expect(totalPotential(summary)).toBe(dollars(1335));
    expect(summary.monthlyRecurring).toBeGreaterThan(0);
  });

  /**
   * The sample history contains a day given entirely to family, with no work
   * logged. The run has to survive it.
   */
  test('a rest day in the history protects the streak rather than breaking it', async () => {
    const db = await openTestDatabase();
    await ensureProfile(db);
    await seedSampleData(db, now);

    const record = await db.get<{ current_streak: number; protected_days: number }>(
      'SELECT current_streak, protected_days FROM gamification LIMIT 1',
    );
    // The rest day sits inside the run, so the count reaches past it...
    expect(record?.current_streak).toBeGreaterThan(5);
    // ...without being inflated by it.
    expect(record?.protected_days).toBe(1);
  });
});
