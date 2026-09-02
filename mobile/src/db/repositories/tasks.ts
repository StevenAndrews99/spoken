import type { SqlDatabase } from '../adapter';
import { newId } from '../ids';
import { toGoal, toProject, toSubtask, toTask, type Row } from '../mappers';
import type { Subtask, Task, TaskStatus, TaskView } from '../models';
import { taskStatusIsOpen } from '../models';
import type { Priority } from '@/domain/core/priority';
import type { SignalBand } from '@/domain/signal/band';
import type { RecurrenceRule } from '@/domain/recurrence/recurrenceRule';

const TASK_COLUMNS = `
  id, title, detail, status, importance, is_someday, due_date, is_hard_deadline,
  scheduled_start, scheduled_end, estimated_duration, actual_duration,
  postponement_count, last_postponed_at, planned_for_date, created_at,
  completed_at, archived_at, waiting_on, others_are_waiting, url, notes,
  sort_order, signal_score, signal_band, signal_updated_at, manual_signal_band,
  recurrence, recurrence_start, project_id, goal_id
`;

export interface NewTaskInput {
  title: string;
  detail?: string;
  status?: TaskStatus;
  importance?: Priority;
  dueDate?: Date | null;
  estimatedDuration?: number | null;
  projectId?: string | null;
  goalId?: string | null;
  isSomeday?: boolean;
  roleIds?: string[];
  areaIds?: string[];
  now?: Date;
}

export async function createTask(db: SqlDatabase, input: NewTaskInput): Promise<Task> {
  const id = newId();
  const now = input.now ?? new Date();

  await db.run(
    `INSERT INTO tasks (id, title, detail, status, importance, is_someday, due_date,
       estimated_duration, created_at, project_id, goal_id)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      input.title,
      input.detail ?? '',
      input.status ?? 'inbox',
      input.importance ?? 2,
      input.isSomeday ? 1 : 0,
      input.dueDate ? input.dueDate.getTime() : null,
      input.estimatedDuration ?? null,
      now.getTime(),
      input.projectId ?? null,
      input.goalId ?? null,
    ],
  );

  // Inherit the project's roles and areas when none were given, so effort is
  // credited without the user tagging every task by hand.
  const roleIds = input.roleIds ?? (input.projectId ? await projectRoleIds(db, input.projectId) : []);
  const areaIds = input.areaIds ?? (input.projectId ? await projectAreaIds(db, input.projectId) : []);
  await setTaskRoles(db, id, roleIds);
  await setTaskAreas(db, id, areaIds);

  const task = await getTask(db, id);
  if (!task) throw new Error('Task disappeared immediately after being created');
  return task;
}

export async function getTask(db: SqlDatabase, id: string): Promise<Task | null> {
  const row = await db.get<Row>(`SELECT ${TASK_COLUMNS} FROM tasks WHERE id = ?`, [id]);
  return row ? toTask(row) : null;
}

export async function allTasks(db: SqlDatabase): Promise<Task[]> {
  const rows = await db.all<Row>(`SELECT ${TASK_COLUMNS} FROM tasks ORDER BY signal_score DESC`);
  return rows.map(toTask);
}

export async function openTasks(db: SqlDatabase): Promise<Task[]> {
  const rows = await db.all<Row>(
    `SELECT ${TASK_COLUMNS} FROM tasks
     WHERE status IN ('inbox', 'active', 'waiting')
     ORDER BY signal_score DESC`,
  );
  return rows.map(toTask);
}

export async function tasksForProject(db: SqlDatabase, projectId: string): Promise<Task[]> {
  const rows = await db.all<Row>(
    `SELECT ${TASK_COLUMNS} FROM tasks WHERE project_id = ? ORDER BY signal_score DESC`,
    [projectId],
  );
  return rows.map(toTask);
}

export async function updateTask(
  db: SqlDatabase,
  id: string,
  changes: Partial<{
    title: string;
    detail: string;
    status: TaskStatus;
    importance: Priority;
    isSomeday: boolean;
    dueDate: Date | null;
    isHardDeadline: boolean;
    scheduledStart: Date | null;
    scheduledEnd: Date | null;
    estimatedDuration: number | null;
    actualDuration: number | null;
    postponementCount: number;
    lastPostponedAt: Date | null;
    plannedForDate: Date | null;
    completedAt: Date | null;
    archivedAt: Date | null;
    waitingOn: string;
    othersAreWaiting: boolean;
    url: string;
    notes: string;
    signalScore: number;
    signalBand: SignalBand;
    signalUpdatedAt: Date | null;
    manualSignalBand: SignalBand | null;
    recurrence: RecurrenceRule | null;
    recurrenceStart: Date | null;
    projectId: string | null;
    goalId: string | null;
  }>,
): Promise<void> {
  const columns: Record<string, unknown> = {
    title: changes.title,
    detail: changes.detail,
    status: changes.status,
    importance: changes.importance,
    is_someday: changes.isSomeday === undefined ? undefined : changes.isSomeday ? 1 : 0,
    due_date: dateColumn(changes, 'dueDate'),
    is_hard_deadline:
      changes.isHardDeadline === undefined ? undefined : changes.isHardDeadline ? 1 : 0,
    scheduled_start: dateColumn(changes, 'scheduledStart'),
    scheduled_end: dateColumn(changes, 'scheduledEnd'),
    estimated_duration: changes.estimatedDuration,
    actual_duration: changes.actualDuration,
    postponement_count: changes.postponementCount,
    last_postponed_at: dateColumn(changes, 'lastPostponedAt'),
    planned_for_date: dateColumn(changes, 'plannedForDate'),
    completed_at: dateColumn(changes, 'completedAt'),
    archived_at: dateColumn(changes, 'archivedAt'),
    waiting_on: changes.waitingOn,
    others_are_waiting:
      changes.othersAreWaiting === undefined ? undefined : changes.othersAreWaiting ? 1 : 0,
    url: changes.url,
    notes: changes.notes,
    signal_score: changes.signalScore,
    signal_band: changes.signalBand,
    signal_updated_at: dateColumn(changes, 'signalUpdatedAt'),
    manual_signal_band: changes.manualSignalBand,
    recurrence:
      changes.recurrence === undefined
        ? undefined
        : changes.recurrence === null
          ? null
          : JSON.stringify(changes.recurrence),
    recurrence_start: dateColumn(changes, 'recurrenceStart'),
    project_id: changes.projectId,
    goal_id: changes.goalId,
  };

  const assignments: string[] = [];
  const params: (string | number | null)[] = [];
  for (const [column, value] of Object.entries(columns)) {
    if (value === undefined) continue;
    assignments.push(`${column} = ?`);
    params.push(value as string | number | null);
  }
  if (assignments.length === 0) return;

  params.push(id);
  await db.run(`UPDATE tasks SET ${assignments.join(', ')} WHERE id = ?`, params);
}

/** Reads an optional date field, distinguishing "not supplied" from "cleared". */
function dateColumn<T extends object, K extends keyof T>(
  changes: T,
  key: K,
): number | null | undefined {
  if (!(key in changes)) return undefined;
  const value = changes[key] as unknown;
  if (value === undefined) return undefined;
  return value instanceof Date ? value.getTime() : null;
}

export async function deleteTask(db: SqlDatabase, id: string): Promise<void> {
  // The dependency rows cascade, so anything this was blocking becomes
  // actionable rather than pointing at a task that no longer exists.
  await db.run('DELETE FROM tasks WHERE id = ?', [id]);
}

// MARK: - Relations

export async function setTaskRoles(db: SqlDatabase, taskId: string, roleIds: string[]): Promise<void> {
  await db.run('DELETE FROM task_roles WHERE task_id = ?', [taskId]);
  for (const roleId of roleIds) {
    await db.run('INSERT OR IGNORE INTO task_roles (task_id, role_id) VALUES (?, ?)', [taskId, roleId]);
  }
}

export async function setTaskAreas(db: SqlDatabase, taskId: string, areaIds: string[]): Promise<void> {
  await db.run('DELETE FROM task_areas WHERE task_id = ?', [taskId]);
  for (const areaId of areaIds) {
    await db.run('INSERT OR IGNORE INTO task_areas (task_id, area_id) VALUES (?, ?)', [taskId, areaId]);
  }
}

async function projectRoleIds(db: SqlDatabase, projectId: string): Promise<string[]> {
  const rows = await db.all<{ role_id: string }>(
    'SELECT role_id FROM project_roles WHERE project_id = ?',
    [projectId],
  );
  return rows.map((row) => row.role_id);
}

async function projectAreaIds(db: SqlDatabase, projectId: string): Promise<string[]> {
  const rows = await db.all<{ area_id: string }>(
    'SELECT area_id FROM project_areas WHERE project_id = ?',
    [projectId],
  );
  return rows.map((row) => row.area_id);
}

/**
 * Declares that `taskId` cannot start until `prerequisiteId` is done.
 *
 * Refuses to create a cycle: two tasks each waiting for the other would leave
 * both permanently blocked and unreachable.
 */
export async function addDependency(
  db: SqlDatabase,
  taskId: string,
  prerequisiteId: string,
): Promise<boolean> {
  if (taskId === prerequisiteId) return false;
  if (await wouldCreateCycle(db, taskId, prerequisiteId)) return false;

  await db.run(
    'INSERT OR IGNORE INTO task_dependencies (task_id, prerequisite_id) VALUES (?, ?)',
    [taskId, prerequisiteId],
  );
  return true;
}

export async function removeDependency(
  db: SqlDatabase,
  taskId: string,
  prerequisiteId: string,
): Promise<void> {
  await db.run(
    'DELETE FROM task_dependencies WHERE task_id = ? AND prerequisite_id = ?',
    [taskId, prerequisiteId],
  );
}

async function wouldCreateCycle(
  db: SqlDatabase,
  taskId: string,
  prerequisiteId: string,
): Promise<boolean> {
  const seen = new Set<string>();
  const queue = [prerequisiteId];

  while (queue.length > 0) {
    const current = queue.pop() as string;
    if (current === taskId) return true;
    if (seen.has(current)) continue;
    seen.add(current);

    const rows = await db.all<{ prerequisite_id: string }>(
      'SELECT prerequisite_id FROM task_dependencies WHERE task_id = ?',
      [current],
    );
    queue.push(...rows.map((row) => row.prerequisite_id));
  }
  return false;
}

// MARK: - Subtasks

export async function subtasksFor(db: SqlDatabase, taskId: string): Promise<Subtask[]> {
  const rows = await db.all<Row>(
    'SELECT * FROM subtasks WHERE task_id = ? ORDER BY sort_order',
    [taskId],
  );
  return rows.map(toSubtask);
}

export async function addSubtask(db: SqlDatabase, taskId: string, title: string): Promise<void> {
  const existing = await db.get<{ count: number }>(
    'SELECT COUNT(*) AS count FROM subtasks WHERE task_id = ?',
    [taskId],
  );
  await db.run(
    'INSERT INTO subtasks (id, task_id, title, sort_order, created_at) VALUES (?, ?, ?, ?, ?)',
    [newId(), taskId, title, existing?.count ?? 0, Date.now()],
  );
}

export async function setSubtaskComplete(
  db: SqlDatabase,
  id: string,
  isComplete: boolean,
): Promise<void> {
  await db.run('UPDATE subtasks SET is_complete = ?, completed_at = ? WHERE id = ?', [
    isComplete ? 1 : 0,
    isComplete ? Date.now() : null,
    id,
  ]);
}

export async function deleteSubtask(db: SqlDatabase, id: string): Promise<void> {
  await db.run('DELETE FROM subtasks WHERE id = ?', [id]);
}

// MARK: - Views

/**
 * Loads every task with the context a list or detail screen needs.
 *
 * Deliberately batched: five queries for the whole set rather than five per
 * task, because the alternative is a query storm behind every screen.
 */
export async function loadTaskViews(db: SqlDatabase, tasks: Task[]): Promise<TaskView[]> {
  if (tasks.length === 0) return [];

  const projects = new Map(
    (await db.all<Row>('SELECT * FROM projects')).map((row) => [
      String(row.id),
      row,
    ]),
  );
  const goals = new Map(
    (await db.all<Row>('SELECT * FROM goals')).map((row) => [String(row.id), row]),
  );

  const roleLinks = await db.all<{ task_id: string; role_id: string }>(
    'SELECT task_id, role_id FROM task_roles',
  );
  const areaLinks = await db.all<{ task_id: string; area_id: string }>(
    'SELECT task_id, area_id FROM task_areas',
  );
  const dependencies = await db.all<{ task_id: string; prerequisite_id: string }>(
    'SELECT task_id, prerequisite_id FROM task_dependencies',
  );
  const subtaskCounts = await db.all<{ task_id: string; total: number; done: number }>(
    'SELECT task_id, COUNT(*) AS total, SUM(is_complete) AS done FROM subtasks GROUP BY task_id',
  );

  const roles = groupByTask(roleLinks, (row) => row.role_id);
  const areas = groupByTask(areaLinks, (row) => row.area_id);
  const blockedBy = groupByTask(dependencies, (row) => row.prerequisite_id);

  const unlocks = new Map<string, string[]>();
  for (const link of dependencies) {
    const list = unlocks.get(link.prerequisite_id) ?? [];
    list.push(link.task_id);
    unlocks.set(link.prerequisite_id, list);
  }

  const counts = new Map(subtaskCounts.map((row) => [row.task_id, row]));
  const statusById = new Map(tasks.map((task) => [task.id, task.status]));

  return tasks.map((task) => {
    const projectRow = task.projectId ? projects.get(task.projectId) : undefined;
    const goalRow = task.goalId ? goals.get(task.goalId) : undefined;
    const blockers = blockedBy.get(task.id) ?? [];
    const count = counts.get(task.id);

    return {
      ...task,
      project: projectRow ? toProject(projectRow) : null,
      goal: goalRow ? toGoal(goalRow) : null,
      roleIds: roles.get(task.id) ?? [],
      areaIds: areas.get(task.id) ?? [],
      blockedByIds: blockers,
      unlocksIds: unlocks.get(task.id) ?? [],
      isBlocked: blockers.some((id) => {
        const status = statusById.get(id);
        return status != null && taskStatusIsOpen(status);
      }),
      subtaskTotal: count?.total ?? 0,
      subtaskDone: count?.done ?? 0,
    };
  });
}

/** Collects a link table into `task id -> related ids`. */
function groupByTask<T extends { task_id: string }>(
  rows: T[],
  pick: (row: T) => string,
): Map<string, string[]> {
  const map = new Map<string, string[]>();
  for (const row of rows) {
    const list = map.get(row.task_id) ?? [];
    list.push(pick(row));
    map.set(row.task_id, list);
  }
  return map;
}
