import type { Priority } from '@/domain/core/priority';
import type { SignalBand } from '@/domain/signal/band';
import type { MomentumState } from '@/domain/momentum/momentum';
import type { Money } from '@/domain/purchasing/money';
import type { PurchaseNecessity, PurchaseStatus, CostCadence } from '@/domain/purchasing/purchasing';
import type { RecurrenceRule } from '@/domain/recurrence/recurrenceRule';
import type { ItemStatus } from '@/domain/items/item';

export type TaskStatus = 'inbox' | 'active' | 'waiting' | 'completed' | 'archived';
export type ProjectStatus = 'idea' | 'active' | 'paused' | 'completed' | 'archived';
export type GoalStatus = 'notStarted' | 'active' | 'paused' | 'completed' | 'abandoned';
export type GoalKind = 'target' | 'frequency' | 'completion' | 'maintenance';
export type CaptureKind = 'unsorted' | 'task' | 'idea' | 'goal' | 'project' | 'purchase' | 'note';
export type PlanSlot = 'bigThree' | 'secondary' | 'personal';
export type WeeklyEntryKind = 'outcome' | 'projectFocus' | 'roleCommitment' | 'personal';
export type MetricDirection = 'increase' | 'decrease';
export type MetricCadence = 'daily' | 'weekly' | 'monthly' | 'quarterly' | 'oneOff';
export type PlanningRhythm = 'dailyAndWeekly' | 'weeklyOnly' | 'light';

/**
 * How a block of time was meant to be spent.
 *
 * `rest`, `family` and `recovery` are first-class here, not an absence of
 * work. A week with a lot of them is not a failed week.
 */
export type TimeBlockKind =
  | 'focus' | 'admin' | 'meeting'
  | 'rest' | 'family' | 'recovery' | 'recreation' | 'unstructured';

export const INTENTIONAL_BLOCK_KINDS: readonly TimeBlockKind[] = [
  'rest', 'family', 'recovery', 'recreation', 'unstructured',
];

export function isIntentionalKind(kind: TimeBlockKind): boolean {
  return INTENTIONAL_BLOCK_KINDS.includes(kind);
}

export type ActivityKind =
  | 'taskCompleted' | 'taskCreated' | 'taskPostponed'
  | 'milestoneReached' | 'goalProgressed' | 'goalCompleted'
  | 'kpiRecorded' | 'focusSessionCompleted' | 'habitCompleted'
  | 'purchaseMade' | 'dailyPlanCompleted' | 'weeklyPlanCompleted'
  | 'weeklyReviewCompleted' | 'intentionalTimeLogged';

export function taskStatusIsOpen(status: TaskStatus): boolean {
  return status === 'inbox' || status === 'active' || status === 'waiting';
}

export function projectStatusIsOpen(status: ProjectStatus): boolean {
  return status === 'idea' || status === 'active' || status === 'paused';
}

export function goalStatusIsOpen(status: GoalStatus): boolean {
  return status === 'notStarted' || status === 'active' || status === 'paused';
}

export interface Profile {
  id: string;
  displayName: string;
  createdAt: Date;
  hasCompletedOnboarding: boolean;
  planningRhythm: PlanningRhythm;
  workingDayStartHour: number;
  workingDayEndHour: number;
  /** 0 = Sunday, matching `Date.getDay()`. */
  weekStartsOn: number;
  showsMascot: boolean;
  signalWeightsJson: string | null;
}

export interface Role {
  id: string;
  name: string;
  detail: string;
  symbol: string;
  colorToken: string;
  sortOrder: number;
  isArchived: boolean;
  isOnWheel: boolean;
  intendedWeight: number;
  createdAt: Date;
}

/** Life areas have the same shape as roles; only their meaning differs. */
export type LifeArea = Role;

export interface Project {
  id: string;
  name: string;
  detail: string;
  symbol: string;
  colorToken: string;
  status: ProjectStatus;
  priority: Priority;
  startDate: Date | null;
  targetDate: Date | null;
  completedAt: Date | null;
  createdAt: Date;
  sortOrder: number;
  momentumScore: number;
  momentumState: MomentumState;
  momentumUpdatedAt: Date | null;
}

export interface Goal {
  id: string;
  title: string;
  detail: string;
  /** Why this matters. Surfaced during planning to keep the goal honest. */
  motivation: string;
  kind: GoalKind;
  status: GoalStatus;
  priority: Priority;
  colorToken: string;
  startDate: Date | null;
  targetDate: Date | null;
  completedAt: Date | null;
  createdAt: Date;
  targetValue: number | null;
  currentValue: number | null;
  unit: string;
  manualProgress: number | null;
  /** The project this goal is filed under. Projects sit at the top of the tree. */
  projectId: string | null;
}

/**
 * How far along a goal is, on 0...1.
 *
 * A number the user typed always wins over the arithmetic: some goals only
 * their owner can measure.
 */
export function goalProgress(goal: Goal): number {
  if (goal.status === 'completed') return 1;
  if (goal.manualProgress != null) return Math.min(1, Math.max(0, goal.manualProgress));
  if (goal.targetValue != null && goal.targetValue !== 0) {
    return Math.min(1, Math.max(0, (goal.currentValue ?? 0) / goal.targetValue));
  }
  return 0;
}

/**
 * A thought worth keeping that is not yet work.
 *
 * Ideas used to have nowhere to live: one captured in the inbox could only
 * become something else or be thrown away. They carry no due date, no signal
 * score and no experience - promoting an idea into a task is the moment it
 * starts counting.
 */
export interface Idea {
  id: string;
  title: string;
  detail: string;
  status: ItemStatus;
  colorToken: string;
  createdAt: Date;
  projectId: string | null;
}

export interface Task {
  id: string;
  title: string;
  detail: string;
  status: TaskStatus;
  /** How consequential the outcome is. Feeds the engine; not the score itself. */
  importance: Priority;
  isSomeday: boolean;
  dueDate: Date | null;
  isHardDeadline: boolean;
  scheduledStart: Date | null;
  scheduledEnd: Date | null;
  /** Seconds. */
  estimatedDuration: number | null;
  actualDuration: number | null;
  postponementCount: number;
  lastPostponedAt: Date | null;
  plannedForDate: Date | null;
  createdAt: Date;
  completedAt: Date | null;
  archivedAt: Date | null;
  waitingOn: string;
  othersAreWaiting: boolean;
  url: string;
  notes: string;
  sortOrder: number;
  /** Cached: written on edit and at day rollover, never inside a render. */
  signalScore: number;
  signalBand: SignalBand;
  signalUpdatedAt: Date | null;
  manualSignalBand: SignalBand | null;
  recurrence: RecurrenceRule | null;
  recurrenceStart: Date | null;
  projectId: string | null;
  goalId: string | null;
}

/** A task with the details a row or detail screen needs, resolved. */
export interface TaskView extends Task {
  project: Project | null;
  goal: Goal | null;
  roleIds: string[];
  areaIds: string[];
  blockedByIds: string[];
  unlocksIds: string[];
  /** True when a prerequisite is still open. */
  isBlocked: boolean;
  subtaskTotal: number;
  subtaskDone: number;
}

export interface Subtask {
  id: string;
  taskId: string;
  title: string;
  isComplete: boolean;
  completedAt: Date | null;
  sortOrder: number;
  createdAt: Date;
}

export interface Milestone {
  id: string;
  title: string;
  detail: string;
  targetDate: Date | null;
  completedAt: Date | null;
  importance: Priority;
  sortOrder: number;
  createdAt: Date;
  projectId: string | null;
  goalId: string | null;
}

export interface Kpi {
  id: string;
  name: string;
  detail: string;
  unit: string;
  targetValue: number;
  startValue: number;
  direction: MetricDirection;
  cadence: MetricCadence;
  sortOrder: number;
  isActive: boolean;
  createdAt: Date;
  projectId: string | null;
  goalId: string | null;
}

export interface KpiMeasurement {
  id: string;
  kpiId: string;
  value: number;
  recordedAt: Date;
  note: string;
}

export interface Capture {
  id: string;
  text: string;
  note: string;
  kind: CaptureKind;
  createdAt: Date;
  processedAt: Date | null;
  resultId: string | null;
}

export interface Purchase {
  id: string;
  name: string;
  detail: string;
  vendor: string;
  url: string;
  /** All money in integer cents. */
  unitPrice: Money;
  quantity: number;
  estimatedTax: Money;
  estimatedShipping: Money;
  currencyCode: string;
  status: PurchaseStatus;
  necessity: PurchaseNecessity;
  priority: Priority;
  category: string;
  targetPurchaseDate: Date | null;
  purchasedAt: Date | null;
  createdAt: Date;
  notes: string;
  sortOrder: number;
  projectId: string | null;
}

export interface RecurringCostRecord {
  id: string;
  name: string;
  detail: string;
  amount: Money;
  cadence: CostCadence;
  currencyCode: string;
  isActive: boolean;
  startDate: Date | null;
  endDate: Date | null;
  createdAt: Date;
  projectId: string | null;
}

export interface TimeBlock {
  id: string;
  title: string;
  startDate: Date;
  endDate: Date;
  kind: TimeBlockKind;
  notes: string;
  createdAt: Date;
  calendarEventId: string | null;
  taskId: string | null;
  projectId: string | null;
}

export interface DailyPlan {
  id: string;
  date: Date;
  intention: string;
  notes: string;
  createdAt: Date;
  completedAt: Date | null;
  isRestDay: boolean;
}

export interface DailyPlanEntry {
  id: string;
  planId: string;
  taskId: string | null;
  slot: PlanSlot;
  sortOrder: number;
  label: string;
}

export interface WeeklyPlan {
  id: string;
  weekStart: Date;
  intention: string;
  notes: string;
  createdAt: Date;
  completedAt: Date | null;
}

export interface WeeklyPlanEntry {
  id: string;
  planId: string;
  title: string;
  kind: WeeklyEntryKind;
  sortOrder: number;
  completedAt: Date | null;
  taskId: string | null;
  projectId: string | null;
  goalId: string | null;
}

/**
 * The numbers a week produced, frozen at review time.
 *
 * Stored rather than recomputed so a review read months later still shows what
 * the user actually saw.
 */
export interface WeeklyReviewSnapshot {
  signalRatio: number | null;
  meaningfulTasksCompleted: number;
  lowSignalTasksCompleted: number;
  tasksPlanned: number;
  tasksCompleted: number;
  focusMinutes: number;
  intentionalMinutes: number;
  goalsProgressed: number;
  projectsProgressed: number;
  milestonesReached: number;
  habitsCompleted: number;
  experienceEarned: number;
  wheelAlignment: number;
  mostNeglectedSpoke: string | null;
  stalledProjectNames: string[];
  repeatedlyPostponedTitles: string[];
  purchasesMade: number;
}

export function emptySnapshot(): WeeklyReviewSnapshot {
  return {
    signalRatio: null,
    meaningfulTasksCompleted: 0,
    lowSignalTasksCompleted: 0,
    tasksPlanned: 0,
    tasksCompleted: 0,
    focusMinutes: 0,
    intentionalMinutes: 0,
    goalsProgressed: 0,
    projectsProgressed: 0,
    milestonesReached: 0,
    habitsCompleted: 0,
    experienceEarned: 0,
    wheelAlignment: 0,
    mostNeglectedSpoke: null,
    stalledProjectNames: [],
    repeatedlyPostponedTitles: [],
    purchasesMade: 0,
  };
}

export interface WeeklyReview {
  id: string;
  weekStart: Date;
  createdAt: Date;
  completedAt: Date | null;
  snapshot: WeeklyReviewSnapshot;
}

export interface ActivityRecord {
  id: string;
  kind: ActivityKind;
  occurredAt: Date;
  title: string;
  projectName: string;
  colorToken: string;
  signalScore: number;
  signalBand: SignalBand;
  /** Seconds. */
  duration: number;
  experience: number;
  priority: Priority;
  progressDelta: number;
  isIntentionalTime: boolean;
  taskId: string | null;
  projectId: string | null;
  goalId: string | null;
  kpiId: string | null;
  milestoneId: string | null;
  /** Roles and areas this effort is credited to. */
  spokeIds: string[];
}

export interface GamificationRecord {
  id: string;
  totalExperience: number;
  currentStreak: number;
  bestStreak: number;
  protectedDays: number;
  lastMeaningfulDay: Date | null;
  updatedAt: Date;
}

export interface Achievement {
  id: string;
  key: string;
  title: string;
  detail: string;
  symbol: string;
  unlockedAt: Date;
}

export interface Habit {
  id: string;
  title: string;
  detail: string;
  symbol: string;
  colorToken: string;
  targetPerPeriod: number;
  isActive: boolean;
  sortOrder: number;
  createdAt: Date;
  roleId: string | null;
  areaId: string | null;
}
