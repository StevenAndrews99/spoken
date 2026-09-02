import type { SqlDatabase } from '@/db/adapter';
import { recordActivity } from '@/db/repositories/activity';
import {
  createArea, createGoal, createKpi, createMilestone, createProject, createRole,
  recordMeasurement, updateProfile,
} from '@/db/repositories/catalog';
import { createCapture } from '@/db/repositories/planning';
import { createIdea } from '@/db/repositories/ideas';
import { createPurchase, createRecurringCost } from '@/db/repositories/purchases';
import { createTask } from '@/db/repositories/tasks';
import { Priority } from '@/domain/core/priority';
import { SignalBand, bandForScore } from '@/domain/signal/band';
import { dollars } from '@/domain/purchasing/money';
import { CostCadence, PurchaseNecessity, PurchaseStatus } from '@/domain/purchasing/purchasing';
import { addDays } from '@/domain/core/dates';
import { refreshAllSignals } from './signalService';
import { refreshAllMomentum } from './momentumService';
import { refreshStreak } from './gamificationService';

/**
 * A realistic person's data, so every screen can be judged with something in
 * it rather than as an empty shell.
 *
 * Offered during onboarding and from Settings. Never seeded automatically -
 * a real user's store must stay theirs.
 */
export async function seedSampleData(db: SqlDatabase, now: Date = new Date()): Promise<void> {
  const day = (offset: number) => addDays(now, offset);

  await updateProfile(db, { displayName: 'Sam' });

  const husband = await createRole(db, { name: 'Partner', symbol: 'heart', colorToken: 'rose', intendedWeight: 25, sortOrder: 0 });
  const entrepreneur = await createRole(db, { name: 'Entrepreneur', colorToken: 'peach', intendedWeight: 30, sortOrder: 1 });
  const professional = await createRole(db, { name: 'Professional', colorToken: 'blue', intendedWeight: 20, sortOrder: 2 });

  const physical = await createArea(db, { name: 'Physical', colorToken: 'sage', intendedWeight: 15, sortOrder: 0 });
  const mental = await createArea(db, { name: 'Mental', colorToken: 'lavender', intendedWeight: 10, sortOrder: 1 });
  const educational = await createArea(db, { name: 'Educational', colorToken: 'clay', intendedWeight: 10, sortOrder: 2 });
  const financial = await createArea(db, { name: 'Financial', colorToken: 'sand', intendedWeight: 10, sortOrder: 3 });
  // Not everything belongs on the wheel; the rest is still tracked.
  await createArea(db, { name: 'Social', colorToken: 'mint', isOnWheel: false, sortOrder: 4 });

  const nexus = await createProject(db, {
    name: 'N3XUS',
    detail: 'Home network and NAS installation service.',
    colorToken: 'blue',
    priority: Priority.critical,
    targetDate: day(45),
    roleIds: [entrepreneur],
    areaIds: [financial, educational],
  });

  const honeyDue = await createProject(db, {
    name: 'HoneyDue',
    detail: 'A shared to-do app for couples.',
    colorToken: 'peach',
    priority: Priority.high,
    targetDate: day(60),
    roleIds: [entrepreneur],
    areaIds: [educational],
  });

  const music = await createProject(db, {
    name: 'Music Production',
    detail: 'Finish and release the first EP.',
    colorToken: 'lavender',
    priority: Priority.normal,
    targetDate: day(120),
    roleIds: [entrepreneur],
    areaIds: [mental],
  });

  const anniversary = await createProject(db, {
    name: 'Anniversary Trip',
    detail: 'Three nights away, somewhere quiet.',
    colorToken: 'rose',
    priority: Priority.high,
    targetDate: day(21),
    roleIds: [husband],
  });

  const launchGoal = await createGoal(db, {
    title: 'Release HoneyDue to the App Store',
    motivation: "I've started four apps and shipped none. This one goes out.",
    priority: Priority.critical,
    targetDate: day(60),
    projectId: honeyDue,
    projectIds: [honeyDue],
  });

  const revenueGoal = await createGoal(db, {
    title: 'Reach ten N3XUS customers',
    motivation: 'Proof this is a business and not a hobby.',
    kind: 'target',
    priority: Priority.critical,
    targetDate: day(90),
    targetValue: 10,
    currentValue: 3,
    unit: 'customers',
    projectId: nexus,
    projectIds: [nexus],
  });

  await createGoal(db, {
    title: 'Train four times a week',
    motivation: 'I think more clearly on the weeks I move.',
    kind: 'frequency',
    priority: Priority.high,
    targetValue: 4,
    currentValue: 2,
    unit: 'sessions',
  });

  // Ideas are not work yet, which is exactly why they need somewhere to sit
  // that is not the task list.
  await createIdea(db, {
    title: 'Widget for the home screen',
    detail: 'Just the one number: how much of this week was signal.',
    projectId: honeyDue,
  });
  await createIdea(db, {
    title: 'Ask the three quietest customers what nearly stopped them buying',
    projectId: nexus,
  });
  await createIdea(db, { title: 'Learn to sail' });

  const leads = await createKpi(db, { name: 'Leads generated', unit: 'leads', targetValue: 40, projectId: nexus, sortOrder: 0 });
  const customers = await createKpi(db, { name: 'Customers acquired', unit: 'customers', targetValue: 10, projectId: nexus, goalId: revenueGoal, sortOrder: 1 });
  const bugs = await createKpi(db, { name: 'Bugs remaining', unit: 'bugs', targetValue: 0, startValue: 24, direction: 'decrease', projectId: honeyDue, sortOrder: 0 });
  const testers = await createKpi(db, { name: 'TestFlight users', unit: 'testers', targetValue: 50, projectId: honeyDue, sortOrder: 1 });

  for (const [kpi, values] of [
    [leads, [4, 9, 14, 19]],
    [customers, [0, 1, 2, 3]],
    [bugs, [24, 21, 17, 14]],
    [testers, [0, 0, 6, 11]],
  ] as const) {
    for (const [index, value] of values.entries()) {
      await recordMeasurement(db, kpi, value, '', day(-24 + index * 7));
    }
  }

  await createMilestone(db, { title: 'MVP feature-complete', targetDate: day(14), importance: Priority.critical, projectId: honeyDue });
  await createMilestone(db, { title: 'First five installations', targetDate: day(30), importance: Priority.high, projectId: nexus });

  const task = async (
    title: string,
    options: { projectId?: string; goalId?: string; importance?: Priority; dueIn?: number; minutes?: number } = {},
  ) =>
    createTask(db, {
      title,
      status: 'active',
      importance: options.importance ?? Priority.normal,
      dueDate: options.dueIn == null ? null : day(options.dueIn),
      estimatedDuration: options.minutes == null ? null : options.minutes * 60,
      projectId: options.projectId ?? null,
      goalId: options.goalId ?? null,
    });

  await task('Finalise N3XUS installation pricing', { projectId: nexus, goalId: revenueGoal, importance: Priority.critical, dueIn: 1, minutes: 60 });
  await task('Complete the authentication flow', { projectId: honeyDue, goalId: launchGoal, importance: Priority.critical, dueIn: 2, minutes: 90 });
  await task('Book the anniversary dinner', { projectId: anniversary, importance: Priority.high, dueIn: 3, minutes: 15 });
  await task('Write the installation checklist', { projectId: nexus, importance: Priority.high, dueIn: 5, minutes: 45 });
  await task('Finish the onboarding screens', { projectId: honeyDue, goalId: launchGoal, importance: Priority.high, dueIn: 6, minutes: 120 });
  await task('Build the customer demo', { projectId: nexus, goalId: revenueGoal, importance: Priority.high, dueIn: 8, minutes: 150 });
  await task('Compare hotels', { projectId: anniversary, dueIn: 7, minutes: 45 });
  await task('Mix down track three', { projectId: music, minutes: 120 });

  const screenshots = await task('Take App Store screenshots', { projectId: honeyDue, goalId: launchGoal, dueIn: 25, minutes: 60 });
  const publish = await task('Submit for App Store review', { projectId: honeyDue, goalId: launchGoal, importance: Priority.critical, dueIn: 28, minutes: 45 });
  // Cannot submit before the screenshots exist.
  await db.run('INSERT INTO task_dependencies (task_id, prerequisite_id) VALUES (?, ?)', [publish.id, screenshots.id]);

  const stale = await task('Prototype NAS monitoring', { projectId: nexus, dueIn: 30, minutes: 180 });
  await db.run('UPDATE tasks SET postponement_count = 4, last_postponed_at = ? WHERE id = ?', [
    day(-3).getTime(), stale.id,
  ]);

  // A few things that are honestly low-signal, so the Noise Filter has
  // something real to work with.
  await task('Tidy up the desktop folders', { importance: Priority.low, minutes: 20 });
  await task('Read the design newsletter backlog', { importance: Priority.low, minutes: 30 });

  for (const text of [
    'Call the electrician about the panel',
    'Idea: a weekly digest email for N3XUS customers',
    'Ask Dad about the old guitar',
  ]) {
    await createCapture(db, text);
  }

  const purchase = async (
    name: string, price: number, status: PurchaseStatus, necessity: PurchaseNecessity,
    vendor: string, projectId: string,
  ) => createPurchase(db, { name, unitPrice: dollars(price), status, necessity, vendor, projectId });

  await purchase('Focusrite Scarlett 2i2', 199, PurchaseStatus.planned, PurchaseNecessity.needed, 'Sweetwater', music);
  await purchase('Studio monitors', 499, PurchaseStatus.planned, PurchaseNecessity.needed, 'Sweetwater', music);
  await purchase('Plugin bundle', 249, PurchaseStatus.saved, PurchaseNecessity.nice, 'Plugin Boutique', music);
  await purchase('Condenser microphone', 299, PurchaseStatus.idea, PurchaseNecessity.wanted, 'B&H', music);
  await purchase('Cable tester', 89, PurchaseStatus.readyToBuy, PurchaseNecessity.needed, 'Amazon', nexus);

  await createRecurringCost(db, { name: 'App Store developer program', amount: dollars(99), cadence: CostCadence.annual, projectId: honeyDue });
  await createRecurringCost(db, { name: 'Backend hosting', amount: dollars(24), cadence: CostCadence.monthly, projectId: honeyDue });
  await createRecurringCost(db, { name: 'DAW subscription', amount: dollars(19.99), cadence: CostCadence.monthly, projectId: music });

  await seedHistory(db, [nexus, honeyDue, music, anniversary], [entrepreneur, professional, husband, physical, educational, financial], day);

  await refreshAllSignals(db, now);
  await refreshAllMomentum(db, now);
  await refreshStreak(db, now);
}

/** Two weeks of history so momentum, the wheel and the ratio all have something truthful to show. */
async function seedHistory(
  db: SqlDatabase,
  projects: string[],
  spokes: string[],
  day: (offset: number) => Date,
): Promise<void> {
  const names = ['N3XUS', 'HoneyDue', 'Music Production', 'Anniversary Trip'];
  const colors = ['blue', 'peach', 'lavender', 'rose'];
  const titles = [
    'Wrote the pricing page', 'Fixed the sync bug', 'Called two leads',
    'Recorded a guitar take', 'Reviewed the install checklist',
    'Cleared the inbox', 'Drafted the launch email', 'Ran the demo',
  ];
  const scores = [82, 64, 71, 28, 55];
  const minutes = [45, 60, 90, 25];

  for (let offset = 1; offset <= 14; offset += 1) {
    // One day given entirely to family, with no work logged against it. That
    // is what makes rest visibly protect the streak rather than merely
    // coexisting with a productive day.
    if (offset === 6) {
      await recordActivity(db, {
        kind: 'intentionalTimeLogged',
        title: 'Day with family',
        occurredAt: day(-offset),
        duration: 6 * 3600,
        isIntentionalTime: true,
        spokeIds: [spokes[2]],
      });
      continue;
    }

    const count = offset % 4 === 0 ? 1 : 3;
    for (let index = 0; index < count; index += 1) {
      const slot = (offset + index) % projects.length;
      const score = scores[(offset + index) % scores.length];
      await recordActivity(db, {
        kind: 'taskCompleted',
        title: titles[(offset + index) % titles.length],
        occurredAt: day(-offset),
        duration: minutes[(offset + index) % minutes.length] * 60,
        signalScore: score,
        signalBand: bandForScore(score),
        experience: Math.round(score / 4),
        projectId: projects[slot],
        projectName: names[slot],
        colorToken: colors[slot],
        spokeIds: [spokes[(offset + index) % spokes.length]],
      });
    }
  }

  await recordActivity(db, {
    kind: 'milestoneReached',
    title: 'First paying customer',
    occurredAt: day(-9),
    experience: 160,
    priority: Priority.high,
    projectId: projects[0],
    projectName: names[0],
    colorToken: colors[0],
  });
}

export { SignalBand };
