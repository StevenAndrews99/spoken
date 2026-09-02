import type { Priority } from '@/domain/core/priority';
import type { SignalBand } from '@/domain/signal/band';
import type { MomentumState } from '@/domain/momentum/momentum';
import type {
  CostCadence,
  PurchaseNecessity,
  PurchaseStatus,
} from '@/domain/purchasing/purchasing';
import type { RecurrenceRule } from '@/domain/recurrence/recurrenceRule';
import type { ItemStatus } from '@/domain/items/item';
import type * as M from './models';

export type Row = Record<string, unknown>;

/**
 * Column readers that coerce rather than trust.
 *
 * SQLite is dynamically typed and a value can always arrive as the wrong
 * shape - an older row, a partial migration, a hand-edited database. Every
 * read has a defined fallback so a single odd value cannot crash a screen.
 */
export const str = (value: unknown, fallback = ''): string =>
  typeof value === 'string' ? value : fallback;

export const num = (value: unknown, fallback = 0): number =>
  typeof value === 'number' && Number.isFinite(value) ? value : fallback;

export const numOrNull = (value: unknown): number | null =>
  typeof value === 'number' && Number.isFinite(value) ? value : null;

export const strOrNull = (value: unknown): string | null =>
  typeof value === 'string' && value !== '' ? value : null;

export const bool = (value: unknown): boolean => value === 1 || value === true;

export const date = (value: unknown): Date | null =>
  typeof value === 'number' ? new Date(value) : null;

export const dateRequired = (value: unknown): Date =>
  new Date(typeof value === 'number' ? value : 0);

function json<T>(value: unknown, fallback: T): T {
  if (typeof value !== 'string' || value === '') return fallback;
  try {
    return JSON.parse(value) as T;
  } catch {
    // A corrupt blob must not take down the screen that reads it.
    return fallback;
  }
}

export function toProfile(row: Row): M.Profile {
  return {
    id: str(row.id),
    displayName: str(row.display_name),
    createdAt: dateRequired(row.created_at),
    hasCompletedOnboarding: bool(row.has_completed_onboarding),
    planningRhythm: str(row.planning_rhythm, 'dailyAndWeekly') as M.PlanningRhythm,
    workingDayStartHour: num(row.working_day_start_hour, 9),
    workingDayEndHour: num(row.working_day_end_hour, 18),
    weekStartsOn: num(row.week_starts_on, 1),
    showsMascot: bool(row.shows_mascot),
    signalWeightsJson: typeof row.signal_weights === 'string' ? row.signal_weights : null,
  };
}

export function toRole(row: Row): M.Role {
  return {
    id: str(row.id),
    name: str(row.name),
    detail: str(row.detail),
    symbol: str(row.symbol, 'person'),
    colorToken: str(row.color_token, 'blue'),
    sortOrder: num(row.sort_order),
    isArchived: bool(row.is_archived),
    isOnWheel: bool(row.is_on_wheel),
    intendedWeight: num(row.intended_weight, 10),
    createdAt: dateRequired(row.created_at),
  };
}

export const toArea = toRole;

export function toProject(row: Row): M.Project {
  return {
    id: str(row.id),
    name: str(row.name),
    detail: str(row.detail),
    symbol: str(row.symbol, 'folder'),
    colorToken: str(row.color_token, 'blue'),
    status: str(row.status, 'active') as M.ProjectStatus,
    priority: num(row.priority, 2) as Priority,
    startDate: date(row.start_date),
    targetDate: date(row.target_date),
    completedAt: date(row.completed_at),
    createdAt: dateRequired(row.created_at),
    sortOrder: num(row.sort_order),
    momentumScore: num(row.momentum_score),
    momentumState: num(row.momentum_state) as MomentumState,
    momentumUpdatedAt: date(row.momentum_updated_at),
  };
}

export function toGoal(row: Row): M.Goal {
  return {
    id: str(row.id),
    title: str(row.title),
    detail: str(row.detail),
    motivation: str(row.motivation),
    kind: str(row.kind, 'completion') as M.GoalKind,
    status: str(row.status, 'active') as M.GoalStatus,
    priority: num(row.priority, 2) as Priority,
    colorToken: str(row.color_token, 'lavender'),
    startDate: date(row.start_date),
    targetDate: date(row.target_date),
    completedAt: date(row.completed_at),
    createdAt: dateRequired(row.created_at),
    targetValue: numOrNull(row.target_value),
    currentValue: numOrNull(row.current_value),
    unit: str(row.unit),
    manualProgress: numOrNull(row.manual_progress),
    projectId: strOrNull(row.project_id),
  };
}

export function toIdea(row: Row): M.Idea {
  return {
    id: str(row.id),
    title: str(row.title),
    detail: str(row.detail),
    status: str(row.status, 'notStarted') as ItemStatus,
    colorToken: str(row.color_token, 'yellow'),
    createdAt: dateRequired(row.created_at),
    projectId: strOrNull(row.project_id),
  };
}

export function toTask(row: Row): M.Task {
  return {
    id: str(row.id),
    title: str(row.title),
    detail: str(row.detail),
    status: str(row.status, 'inbox') as M.TaskStatus,
    importance: num(row.importance, 2) as Priority,
    isSomeday: bool(row.is_someday),
    dueDate: date(row.due_date),
    isHardDeadline: bool(row.is_hard_deadline),
    scheduledStart: date(row.scheduled_start),
    scheduledEnd: date(row.scheduled_end),
    estimatedDuration: numOrNull(row.estimated_duration),
    actualDuration: numOrNull(row.actual_duration),
    postponementCount: num(row.postponement_count),
    lastPostponedAt: date(row.last_postponed_at),
    plannedForDate: date(row.planned_for_date),
    createdAt: dateRequired(row.created_at),
    completedAt: date(row.completed_at),
    archivedAt: date(row.archived_at),
    waitingOn: str(row.waiting_on),
    othersAreWaiting: bool(row.others_are_waiting),
    url: str(row.url),
    notes: str(row.notes),
    sortOrder: num(row.sort_order),
    signalScore: num(row.signal_score),
    signalBand: num(row.signal_band, 1) as SignalBand,
    signalUpdatedAt: date(row.signal_updated_at),
    manualSignalBand: numOrNull(row.manual_signal_band) as SignalBand | null,
    recurrence: json<RecurrenceRule | null>(row.recurrence, null),
    recurrenceStart: date(row.recurrence_start),
    projectId: typeof row.project_id === 'string' ? row.project_id : null,
    goalId: typeof row.goal_id === 'string' ? row.goal_id : null,
  };
}

export function toSubtask(row: Row): M.Subtask {
  return {
    id: str(row.id),
    taskId: str(row.task_id),
    title: str(row.title),
    isComplete: bool(row.is_complete),
    completedAt: date(row.completed_at),
    sortOrder: num(row.sort_order),
    createdAt: dateRequired(row.created_at),
  };
}

export function toMilestone(row: Row): M.Milestone {
  return {
    id: str(row.id),
    title: str(row.title),
    detail: str(row.detail),
    targetDate: date(row.target_date),
    completedAt: date(row.completed_at),
    importance: num(row.importance, 2) as Priority,
    sortOrder: num(row.sort_order),
    createdAt: dateRequired(row.created_at),
    projectId: typeof row.project_id === 'string' ? row.project_id : null,
    goalId: typeof row.goal_id === 'string' ? row.goal_id : null,
  };
}

export function toKpi(row: Row): M.Kpi {
  return {
    id: str(row.id),
    name: str(row.name),
    detail: str(row.detail),
    unit: str(row.unit),
    targetValue: num(row.target_value),
    startValue: num(row.start_value),
    direction: str(row.direction, 'increase') as M.MetricDirection,
    cadence: str(row.cadence, 'weekly') as M.MetricCadence,
    sortOrder: num(row.sort_order),
    isActive: bool(row.is_active),
    createdAt: dateRequired(row.created_at),
    projectId: typeof row.project_id === 'string' ? row.project_id : null,
    goalId: typeof row.goal_id === 'string' ? row.goal_id : null,
  };
}

export function toMeasurement(row: Row): M.KpiMeasurement {
  return {
    id: str(row.id),
    kpiId: str(row.kpi_id),
    value: num(row.value),
    recordedAt: dateRequired(row.recorded_at),
    note: str(row.note),
  };
}

export function toCapture(row: Row): M.Capture {
  return {
    id: str(row.id),
    text: str(row.text),
    note: str(row.note),
    kind: str(row.kind, 'unsorted') as M.CaptureKind,
    createdAt: dateRequired(row.created_at),
    processedAt: date(row.processed_at),
    resultId: typeof row.result_id === 'string' ? row.result_id : null,
  };
}

export function toPurchase(row: Row): M.Purchase {
  return {
    id: str(row.id),
    name: str(row.name),
    detail: str(row.detail),
    vendor: str(row.vendor),
    url: str(row.url),
    unitPrice: num(row.unit_price),
    quantity: num(row.quantity, 1),
    estimatedTax: num(row.estimated_tax),
    estimatedShipping: num(row.estimated_shipping),
    currencyCode: str(row.currency_code, 'USD'),
    status: num(row.status) as PurchaseStatus,
    necessity: num(row.necessity) as PurchaseNecessity,
    priority: num(row.priority, 2) as Priority,
    category: str(row.category),
    targetPurchaseDate: date(row.target_purchase_date),
    purchasedAt: date(row.purchased_at),
    createdAt: dateRequired(row.created_at),
    notes: str(row.notes),
    sortOrder: num(row.sort_order),
    projectId: typeof row.project_id === 'string' ? row.project_id : null,
  };
}

export function toRecurringCost(row: Row): M.RecurringCostRecord {
  return {
    id: str(row.id),
    name: str(row.name),
    detail: str(row.detail),
    amount: num(row.amount),
    cadence: num(row.cadence, 2) as CostCadence,
    currencyCode: str(row.currency_code, 'USD'),
    isActive: bool(row.is_active),
    startDate: date(row.start_date),
    endDate: date(row.end_date),
    createdAt: dateRequired(row.created_at),
    projectId: typeof row.project_id === 'string' ? row.project_id : null,
  };
}

export function toTimeBlock(row: Row): M.TimeBlock {
  return {
    id: str(row.id),
    title: str(row.title),
    startDate: dateRequired(row.start_date),
    endDate: dateRequired(row.end_date),
    kind: str(row.kind, 'focus') as M.TimeBlockKind,
    notes: str(row.notes),
    createdAt: dateRequired(row.created_at),
    calendarEventId: typeof row.calendar_event_id === 'string' ? row.calendar_event_id : null,
    taskId: typeof row.task_id === 'string' ? row.task_id : null,
    projectId: typeof row.project_id === 'string' ? row.project_id : null,
  };
}

export function toDailyPlan(row: Row): M.DailyPlan {
  return {
    id: str(row.id),
    date: dateRequired(row.date),
    intention: str(row.intention),
    notes: str(row.notes),
    createdAt: dateRequired(row.created_at),
    completedAt: date(row.completed_at),
    isRestDay: bool(row.is_rest_day),
  };
}

export function toDailyPlanEntry(row: Row): M.DailyPlanEntry {
  return {
    id: str(row.id),
    planId: str(row.plan_id),
    taskId: typeof row.task_id === 'string' ? row.task_id : null,
    slot: str(row.slot, 'bigThree') as M.PlanSlot,
    sortOrder: num(row.sort_order),
    label: str(row.label),
  };
}

export function toWeeklyPlan(row: Row): M.WeeklyPlan {
  return {
    id: str(row.id),
    weekStart: dateRequired(row.week_start),
    intention: str(row.intention),
    notes: str(row.notes),
    createdAt: dateRequired(row.created_at),
    completedAt: date(row.completed_at),
  };
}

export function toWeeklyPlanEntry(row: Row): M.WeeklyPlanEntry {
  return {
    id: str(row.id),
    planId: str(row.plan_id),
    title: str(row.title),
    kind: str(row.kind, 'outcome') as M.WeeklyEntryKind,
    sortOrder: num(row.sort_order),
    completedAt: date(row.completed_at),
    taskId: typeof row.task_id === 'string' ? row.task_id : null,
    projectId: typeof row.project_id === 'string' ? row.project_id : null,
    goalId: typeof row.goal_id === 'string' ? row.goal_id : null,
  };
}

export function toWeeklyReview(row: Row): M.WeeklyReview {
  return {
    id: str(row.id),
    weekStart: dateRequired(row.week_start),
    createdAt: dateRequired(row.created_at),
    completedAt: date(row.completed_at),
    snapshot: json(row.snapshot, emptySnapshotValue()),
  };
}

function emptySnapshotValue(): M.WeeklyReviewSnapshot {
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

export function toActivity(row: Row): M.ActivityRecord {
  const spokes = str(row.spoke_ids);
  return {
    id: str(row.id),
    kind: str(row.kind, 'taskCompleted') as M.ActivityKind,
    occurredAt: dateRequired(row.occurred_at),
    title: str(row.title),
    projectName: str(row.project_name),
    colorToken: str(row.color_token, 'slate'),
    signalScore: num(row.signal_score),
    signalBand: num(row.signal_band, 1) as SignalBand,
    duration: num(row.duration),
    experience: num(row.experience),
    priority: num(row.priority, 2) as Priority,
    progressDelta: num(row.progress_delta),
    isIntentionalTime: bool(row.is_intentional),
    taskId: typeof row.task_id === 'string' ? row.task_id : null,
    projectId: typeof row.project_id === 'string' ? row.project_id : null,
    goalId: typeof row.goal_id === 'string' ? row.goal_id : null,
    kpiId: typeof row.kpi_id === 'string' ? row.kpi_id : null,
    milestoneId: typeof row.milestone_id === 'string' ? row.milestone_id : null,
    spokeIds: spokes === '' ? [] : spokes.split(','),
  };
}

export function toGamification(row: Row): M.GamificationRecord {
  return {
    id: str(row.id),
    totalExperience: num(row.total_experience),
    currentStreak: num(row.current_streak),
    bestStreak: num(row.best_streak),
    protectedDays: num(row.protected_days),
    lastMeaningfulDay: date(row.last_meaningful_day),
    updatedAt: dateRequired(row.updated_at),
  };
}

export function toAchievement(row: Row): M.Achievement {
  return {
    id: str(row.id),
    key: str(row.key),
    title: str(row.title),
    detail: str(row.detail),
    symbol: str(row.symbol, 'trophy'),
    unlockedAt: dateRequired(row.unlocked_at),
  };
}

export function toHabit(row: Row): M.Habit {
  return {
    id: str(row.id),
    title: str(row.title),
    detail: str(row.detail),
    symbol: str(row.symbol, 'repeat'),
    colorToken: str(row.color_token, 'mint'),
    targetPerPeriod: num(row.target_per_period, 1),
    isActive: bool(row.is_active),
    sortOrder: num(row.sort_order),
    createdAt: dateRequired(row.created_at),
    roleId: typeof row.role_id === 'string' ? row.role_id : null,
    areaId: typeof row.area_id === 'string' ? row.area_id : null,
  };
}
