import type { SqlDatabase } from '../adapter';
import { newId } from '../ids';
import {
  toArea, toGoal, toKpi, toMeasurement, toMilestone, toProfile, toProject, toRole,
  type Row,
} from '../mappers';
import type {
  Goal, Kpi, KpiMeasurement, LifeArea, Milestone, Profile, Project, Role,
} from '../models';

// MARK: - Profile

export async function getProfile(db: SqlDatabase): Promise<Profile | null> {
  const row = await db.get<Row>('SELECT * FROM profile LIMIT 1');
  return row ? toProfile(row) : null;
}

export async function ensureProfile(db: SqlDatabase): Promise<Profile> {
  const existing = await getProfile(db);
  if (existing) return existing;

  await db.run('INSERT INTO profile (id, created_at) VALUES (?, ?)', [newId(), Date.now()]);
  const created = await getProfile(db);
  if (!created) throw new Error('Profile could not be created');
  return created;
}

export async function updateProfile(
  db: SqlDatabase,
  changes: Partial<{
    displayName: string;
    hasCompletedOnboarding: boolean;
    planningRhythm: string;
    workingDayStartHour: number;
    workingDayEndHour: number;
    weekStartsOn: number;
    showsMascot: boolean;
    signalWeightsJson: string | null;
  }>,
): Promise<void> {
  const profile = await ensureProfile(db);
  const columns: Record<string, unknown> = {
    display_name: changes.displayName,
    has_completed_onboarding:
      changes.hasCompletedOnboarding === undefined ? undefined : changes.hasCompletedOnboarding ? 1 : 0,
    planning_rhythm: changes.planningRhythm,
    working_day_start_hour: changes.workingDayStartHour,
    working_day_end_hour: changes.workingDayEndHour,
    week_starts_on: changes.weekStartsOn,
    shows_mascot: changes.showsMascot === undefined ? undefined : changes.showsMascot ? 1 : 0,
    signal_weights: changes.signalWeightsJson,
  };

  const assignments: string[] = [];
  const params: (string | number | null)[] = [];
  for (const [column, value] of Object.entries(columns)) {
    if (value === undefined) continue;
    assignments.push(`${column} = ?`);
    params.push(value as string | number | null);
  }
  if (assignments.length === 0) return;

  params.push(profile.id);
  await db.run(`UPDATE profile SET ${assignments.join(', ')} WHERE id = ?`, params);
}

// MARK: - Roles and areas

export async function allRoles(db: SqlDatabase): Promise<Role[]> {
  const rows = await db.all<Row>('SELECT * FROM roles ORDER BY sort_order, name');
  return rows.map(toRole);
}

export async function allAreas(db: SqlDatabase): Promise<LifeArea[]> {
  const rows = await db.all<Row>('SELECT * FROM areas ORDER BY sort_order, name');
  return rows.map(toArea);
}

export interface IdentityInput {
  name: string;
  detail?: string;
  symbol?: string;
  colorToken?: string;
  intendedWeight?: number;
  isOnWheel?: boolean;
  sortOrder?: number;
}

export async function createRole(db: SqlDatabase, input: IdentityInput): Promise<string> {
  return createIdentity(db, 'roles', input, 'person', 'blue');
}

export async function createArea(db: SqlDatabase, input: IdentityInput): Promise<string> {
  return createIdentity(db, 'areas', input, 'sparkles', 'sage');
}

async function createIdentity(
  db: SqlDatabase,
  table: 'roles' | 'areas',
  input: IdentityInput,
  defaultSymbol: string,
  defaultColor: string,
): Promise<string> {
  const id = newId();
  await db.run(
    `INSERT INTO ${table}
       (id, name, detail, symbol, color_token, sort_order, is_on_wheel, intended_weight, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      input.name,
      input.detail ?? '',
      input.symbol ?? defaultSymbol,
      input.colorToken ?? defaultColor,
      input.sortOrder ?? 0,
      input.isOnWheel === false ? 0 : 1,
      input.intendedWeight ?? 10,
      Date.now(),
    ],
  );
  return id;
}

export async function updateIdentity(
  db: SqlDatabase,
  table: 'roles' | 'areas',
  id: string,
  input: IdentityInput,
): Promise<void> {
  await db.run(
    `UPDATE ${table}
     SET name = ?, detail = ?, symbol = ?, color_token = ?, is_on_wheel = ?, intended_weight = ?
     WHERE id = ?`,
    [
      input.name,
      input.detail ?? '',
      input.symbol ?? 'person',
      input.colorToken ?? 'blue',
      input.isOnWheel === false ? 0 : 1,
      input.intendedWeight ?? 10,
      id,
    ],
  );
}

export async function deleteIdentity(
  db: SqlDatabase,
  table: 'roles' | 'areas',
  id: string,
): Promise<void> {
  await db.run(`DELETE FROM ${table} WHERE id = ?`, [id]);
}

// MARK: - Projects

export async function allProjects(db: SqlDatabase): Promise<Project[]> {
  const rows = await db.all<Row>('SELECT * FROM projects ORDER BY sort_order, name');
  return rows.map(toProject);
}

export async function getProject(db: SqlDatabase, id: string): Promise<Project | null> {
  const row = await db.get<Row>('SELECT * FROM projects WHERE id = ?', [id]);
  return row ? toProject(row) : null;
}

export interface ProjectInput {
  name: string;
  detail?: string;
  symbol?: string;
  colorToken?: string;
  status?: string;
  priority?: number;
  targetDate?: Date | null;
  roleIds?: string[];
  areaIds?: string[];
}

export async function createProject(db: SqlDatabase, input: ProjectInput): Promise<string> {
  const id = newId();
  await db.run(
    `INSERT INTO projects (id, name, detail, symbol, color_token, status, priority, target_date, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      input.name,
      input.detail ?? '',
      input.symbol ?? 'folder',
      input.colorToken ?? 'blue',
      input.status ?? 'active',
      input.priority ?? 2,
      input.targetDate ? input.targetDate.getTime() : null,
      Date.now(),
    ],
  );
  await setProjectRoles(db, id, input.roleIds ?? []);
  await setProjectAreas(db, id, input.areaIds ?? []);
  return id;
}

export async function updateProject(
  db: SqlDatabase,
  id: string,
  input: ProjectInput,
): Promise<void> {
  await db.run(
    `UPDATE projects
     SET name = ?, detail = ?, symbol = ?, color_token = ?, status = ?, priority = ?, target_date = ?
     WHERE id = ?`,
    [
      input.name,
      input.detail ?? '',
      input.symbol ?? 'folder',
      input.colorToken ?? 'blue',
      input.status ?? 'active',
      input.priority ?? 2,
      input.targetDate ? input.targetDate.getTime() : null,
      id,
    ],
  );
  if (input.roleIds) await setProjectRoles(db, id, input.roleIds);
  if (input.areaIds) await setProjectAreas(db, id, input.areaIds);
}

export async function setProjectStatus(
  db: SqlDatabase,
  id: string,
  status: string,
  at: Date = new Date(),
): Promise<void> {
  await db.run(
    `UPDATE projects
     SET status = ?,
         completed_at = CASE WHEN ? = 'completed' THEN ? ELSE NULL END
     WHERE id = ?`,
    [status, status, at.getTime(), id],
  );
}

export async function updateProjectMomentum(
  db: SqlDatabase,
  id: string,
  score: number,
  state: number,
  now: Date,
): Promise<void> {
  await db.run(
    'UPDATE projects SET momentum_score = ?, momentum_state = ?, momentum_updated_at = ? WHERE id = ?',
    [score, state, now.getTime(), id],
  );
}

/** Tasks and purchases are detached rather than deleted; the schema enforces it. */
export async function deleteProject(db: SqlDatabase, id: string): Promise<void> {
  await db.run('DELETE FROM projects WHERE id = ?', [id]);
}

export async function setProjectRoles(db: SqlDatabase, projectId: string, roleIds: string[]) {
  await db.run('DELETE FROM project_roles WHERE project_id = ?', [projectId]);
  for (const roleId of roleIds) {
    await db.run('INSERT OR IGNORE INTO project_roles (project_id, role_id) VALUES (?, ?)', [
      projectId, roleId,
    ]);
  }
}

export async function setProjectAreas(db: SqlDatabase, projectId: string, areaIds: string[]) {
  await db.run('DELETE FROM project_areas WHERE project_id = ?', [projectId]);
  for (const areaId of areaIds) {
    await db.run('INSERT OR IGNORE INTO project_areas (project_id, area_id) VALUES (?, ?)', [
      projectId, areaId,
    ]);
  }
}

export async function projectRoleIds(db: SqlDatabase, projectId: string): Promise<string[]> {
  const rows = await db.all<{ role_id: string }>(
    'SELECT role_id FROM project_roles WHERE project_id = ?', [projectId],
  );
  return rows.map((row) => row.role_id);
}

export async function projectAreaIds(db: SqlDatabase, projectId: string): Promise<string[]> {
  const rows = await db.all<{ area_id: string }>(
    'SELECT area_id FROM project_areas WHERE project_id = ?', [projectId],
  );
  return rows.map((row) => row.area_id);
}

// MARK: - Goals

export async function allGoals(db: SqlDatabase): Promise<Goal[]> {
  const rows = await db.all<Row>('SELECT * FROM goals ORDER BY created_at DESC');
  return rows.map(toGoal);
}

export async function getGoal(db: SqlDatabase, id: string): Promise<Goal | null> {
  const row = await db.get<Row>('SELECT * FROM goals WHERE id = ?', [id]);
  return row ? toGoal(row) : null;
}

export interface GoalInput {
  title: string;
  detail?: string;
  motivation?: string;
  kind?: string;
  status?: string;
  priority?: number;
  colorToken?: string;
  targetDate?: Date | null;
  targetValue?: number | null;
  currentValue?: number | null;
  unit?: string;
  /** The project this goal is filed under. */
  projectId?: string | null;
  projectIds?: string[];
}

export async function createGoal(db: SqlDatabase, input: GoalInput): Promise<string> {
  const id = newId();
  await db.run(
    `INSERT INTO goals
       (id, title, detail, motivation, kind, status, priority, color_token,
        target_date, target_value, current_value, unit, created_at, project_id)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      input.title,
      input.detail ?? '',
      input.motivation ?? '',
      input.kind ?? 'completion',
      input.status ?? 'active',
      input.priority ?? 2,
      input.colorToken ?? 'lavender',
      input.targetDate ? input.targetDate.getTime() : null,
      input.targetValue ?? null,
      input.currentValue ?? null,
      input.unit ?? '',
      Date.now(),
      input.projectId ?? null,
    ],
  );
  await setGoalProjects(db, id, input.projectIds ?? []);
  return id;
}

export async function updateGoal(db: SqlDatabase, id: string, input: GoalInput): Promise<void> {
  await db.run(
    `UPDATE goals
     SET title = ?, detail = ?, motivation = ?, kind = ?, status = ?, priority = ?,
         color_token = ?, target_date = ?, target_value = ?, current_value = ?, unit = ?,
         completed_at = CASE WHEN ? = 'completed' AND completed_at IS NULL THEN ? ELSE completed_at END
     WHERE id = ?`,
    [
      input.title,
      input.detail ?? '',
      input.motivation ?? '',
      input.kind ?? 'completion',
      input.status ?? 'active',
      input.priority ?? 2,
      input.colorToken ?? 'lavender',
      input.targetDate ? input.targetDate.getTime() : null,
      input.targetValue ?? null,
      input.currentValue ?? null,
      input.unit ?? '',
      input.status ?? 'active',
      Date.now(),
      id,
    ],
  );
  if (input.projectIds) await setGoalProjects(db, id, input.projectIds);
}

/**
 * Narrow writes for the two things a goal screen changes constantly.
 *
 * Kept apart from `updateGoal` so nudging a number never has to round-trip the
 * whole record — and so it cannot quietly blank a field the caller forgot.
 */
export async function setGoalMeasurement(
  db: SqlDatabase,
  id: string,
  values: { currentValue?: number | null; manualProgress?: number | null },
): Promise<void> {
  if (values.currentValue !== undefined) {
    await db.run('UPDATE goals SET current_value = ? WHERE id = ?', [values.currentValue, id]);
  }
  if (values.manualProgress !== undefined) {
    await db.run('UPDATE goals SET manual_progress = ? WHERE id = ?', [values.manualProgress, id]);
  }
}

export async function setGoalParent(
  db: SqlDatabase,
  id: string,
  projectId: string | null,
): Promise<void> {
  await db.run('UPDATE goals SET project_id = ? WHERE id = ?', [projectId, id]);
}

export async function setGoalStatus(
  db: SqlDatabase,
  id: string,
  status: string,
  at: Date = new Date(),
): Promise<void> {
  await db.run(
    `UPDATE goals
     SET status = ?,
         completed_at = CASE WHEN ? = 'completed' THEN ? ELSE NULL END
     WHERE id = ?`,
    [status, status, at.getTime(), id],
  );
}

export async function deleteGoal(db: SqlDatabase, id: string): Promise<void> {
  await db.run('DELETE FROM goals WHERE id = ?', [id]);
}

export async function setGoalProjects(db: SqlDatabase, goalId: string, projectIds: string[]) {
  await db.run('DELETE FROM goal_projects WHERE goal_id = ?', [goalId]);
  for (const projectId of projectIds) {
    await db.run('INSERT OR IGNORE INTO goal_projects (goal_id, project_id) VALUES (?, ?)', [
      goalId, projectId,
    ]);
  }
}

export async function goalProjectIds(db: SqlDatabase, goalId: string): Promise<string[]> {
  const rows = await db.all<{ project_id: string }>(
    'SELECT project_id FROM goal_projects WHERE goal_id = ?', [goalId],
  );
  return rows.map((row) => row.project_id);
}

// MARK: - Milestones and KPIs

export async function milestonesFor(
  db: SqlDatabase,
  owner: { projectId?: string; goalId?: string },
): Promise<Milestone[]> {
  const rows = owner.projectId
    ? await db.all<Row>('SELECT * FROM milestones WHERE project_id = ? ORDER BY target_date', [owner.projectId])
    : await db.all<Row>('SELECT * FROM milestones WHERE goal_id = ? ORDER BY target_date', [owner.goalId ?? '']);
  return rows.map(toMilestone);
}

export async function createMilestone(
  db: SqlDatabase,
  input: { title: string; targetDate?: Date | null; importance?: number; projectId?: string | null; goalId?: string | null },
): Promise<string> {
  const id = newId();
  await db.run(
    `INSERT INTO milestones (id, title, target_date, importance, created_at, project_id, goal_id)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      input.title,
      input.targetDate ? input.targetDate.getTime() : null,
      input.importance ?? 2,
      Date.now(),
      input.projectId ?? null,
      input.goalId ?? null,
    ],
  );
  return id;
}

export async function completeMilestone(db: SqlDatabase, id: string, at: Date): Promise<void> {
  await db.run('UPDATE milestones SET completed_at = ? WHERE id = ?', [at.getTime(), id]);
}

export async function kpisFor(
  db: SqlDatabase,
  owner: { projectId?: string; goalId?: string },
): Promise<Kpi[]> {
  const rows = owner.projectId
    ? await db.all<Row>('SELECT * FROM kpis WHERE project_id = ? ORDER BY sort_order', [owner.projectId])
    : await db.all<Row>('SELECT * FROM kpis WHERE goal_id = ? ORDER BY sort_order', [owner.goalId ?? '']);
  return rows.map(toKpi);
}

export async function allKpis(db: SqlDatabase): Promise<Kpi[]> {
  const rows = await db.all<Row>('SELECT * FROM kpis ORDER BY sort_order');
  return rows.map(toKpi);
}

export async function createKpi(
  db: SqlDatabase,
  input: {
    name: string; unit?: string; targetValue: number; startValue?: number;
    direction?: string; cadence?: string; sortOrder?: number;
    projectId?: string | null; goalId?: string | null;
  },
): Promise<string> {
  const id = newId();
  await db.run(
    `INSERT INTO kpis (id, name, unit, target_value, start_value, direction, cadence, sort_order, created_at, project_id, goal_id)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id, input.name, input.unit ?? '', input.targetValue, input.startValue ?? 0,
      input.direction ?? 'increase', input.cadence ?? 'weekly', input.sortOrder ?? 0,
      Date.now(), input.projectId ?? null, input.goalId ?? null,
    ],
  );
  return id;
}

export async function measurementsFor(db: SqlDatabase, kpiId: string): Promise<KpiMeasurement[]> {
  const rows = await db.all<Row>(
    'SELECT * FROM kpi_measurements WHERE kpi_id = ? ORDER BY recorded_at', [kpiId],
  );
  return rows.map(toMeasurement);
}

export async function recordMeasurement(
  db: SqlDatabase,
  kpiId: string,
  value: number,
  note = '',
  at: Date = new Date(),
): Promise<void> {
  await db.run(
    'INSERT INTO kpi_measurements (id, kpi_id, value, recorded_at, note) VALUES (?, ?, ?, ?, ?)',
    [newId(), kpiId, value, at.getTime(), note],
  );
}
