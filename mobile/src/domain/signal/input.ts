import type { Priority } from '../core/priority';
import { Priority as P } from '../core/priority';
import { unit } from '../core/math';
import type { SignalBand } from './band';

/** The parent project's contribution to a task's strategic alignment. */
export interface ProjectSignalContext {
  priority: Priority;
  isActive: boolean;
  targetDate?: Date | null;
}

/** The related goal's contribution to a task's strategic alignment. */
export interface GoalSignalContext {
  priority: Priority;
  isActive: boolean;
  targetDate?: Date | null;
  /** 0...1 progress. Goals close to completion get a small closing nudge. */
  progress: number;
}

/**
 * Everything the Signal Engine needs to score one task.
 *
 * A plain value on purpose: the engine never touches the database, so it can
 * be exercised exhaustively in tests and reused by a future intelligence layer.
 */
export interface SignalInput {
  /** How consequential the outcome is, as declared by the user. */
  importance: Priority;
  dueDate?: Date | null;
  /** A soft due date ("would like to") counts for less than a commitment. */
  isHardDeadline: boolean;
  /** Seconds. */
  estimatedDuration?: number | null;
  /** Number of other tasks that cannot start until this one is done. */
  unlocksCount: number;
  /** True when this task has prerequisites that are not yet complete. */
  isBlocked: boolean;
  /** True when another person is waiting on this. */
  othersAreWaiting: boolean;
  /** How many times the user has pushed this forward. */
  postponementCount: number;
  createdAt: Date;
  project?: ProjectSignalContext | null;
  goal?: GoalSignalContext | null;
  /** Explicitly parked by the user. Always resolves to Someday. */
  isSomeday: boolean;
  /** A user override always wins over the calculation. */
  manualBand?: SignalBand | null;
}

export function makeSignalInput(overrides: Partial<SignalInput> = {}): SignalInput {
  return {
    importance: P.normal,
    dueDate: null,
    isHardDeadline: true,
    estimatedDuration: null,
    unlocksCount: 0,
    isBlocked: false,
    othersAreWaiting: false,
    postponementCount: 0,
    createdAt: new Date(),
    project: null,
    goal: null,
    isSomeday: false,
    manualBand: null,
    ...overrides,
  };
}

export function makeProjectContext(
  priority: Priority,
  options: { isActive?: boolean; targetDate?: Date | null } = {},
): ProjectSignalContext {
  return {
    priority,
    isActive: options.isActive ?? true,
    targetDate: options.targetDate ?? null,
  };
}

export function makeGoalContext(
  priority: Priority,
  options: { isActive?: boolean; targetDate?: Date | null; progress?: number } = {},
): GoalSignalContext {
  return {
    priority,
    isActive: options.isActive ?? true,
    targetDate: options.targetDate ?? null,
    progress: unit(options.progress ?? 0),
  };
}
