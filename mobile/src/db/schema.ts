import type { SqlDatabase } from './adapter';

/**
 * Schema migrations, applied in order and tracked with SQLite's `user_version`.
 *
 * Each entry is append-only: once a migration has shipped it is never edited,
 * because a user's device has already run it.
 */
export const MIGRATIONS: string[] = [
  // 1 - initial schema
  `
  CREATE TABLE profile (
    id                     TEXT PRIMARY KEY,
    display_name           TEXT NOT NULL DEFAULT '',
    created_at             INTEGER NOT NULL,
    has_completed_onboarding INTEGER NOT NULL DEFAULT 0,
    planning_rhythm        TEXT NOT NULL DEFAULT 'dailyAndWeekly',
    working_day_start_hour INTEGER NOT NULL DEFAULT 9,
    working_day_end_hour   INTEGER NOT NULL DEFAULT 18,
    week_starts_on         INTEGER NOT NULL DEFAULT 1,
    shows_mascot           INTEGER NOT NULL DEFAULT 1,
    signal_weights         TEXT
  );

  CREATE TABLE roles (
    id              TEXT PRIMARY KEY,
    name            TEXT NOT NULL,
    detail          TEXT NOT NULL DEFAULT '',
    symbol          TEXT NOT NULL DEFAULT 'person',
    color_token     TEXT NOT NULL DEFAULT 'blue',
    sort_order      INTEGER NOT NULL DEFAULT 0,
    is_archived     INTEGER NOT NULL DEFAULT 0,
    is_on_wheel     INTEGER NOT NULL DEFAULT 1,
    intended_weight REAL NOT NULL DEFAULT 10,
    created_at      INTEGER NOT NULL
  );

  CREATE TABLE areas (
    id              TEXT PRIMARY KEY,
    name            TEXT NOT NULL,
    detail          TEXT NOT NULL DEFAULT '',
    symbol          TEXT NOT NULL DEFAULT 'sparkles',
    color_token     TEXT NOT NULL DEFAULT 'sage',
    sort_order      INTEGER NOT NULL DEFAULT 0,
    is_archived     INTEGER NOT NULL DEFAULT 0,
    is_on_wheel     INTEGER NOT NULL DEFAULT 1,
    intended_weight REAL NOT NULL DEFAULT 10,
    created_at      INTEGER NOT NULL
  );

  CREATE TABLE projects (
    id             TEXT PRIMARY KEY,
    name           TEXT NOT NULL,
    detail         TEXT NOT NULL DEFAULT '',
    symbol         TEXT NOT NULL DEFAULT 'folder',
    color_token    TEXT NOT NULL DEFAULT 'blue',
    status         TEXT NOT NULL DEFAULT 'active',
    priority       INTEGER NOT NULL DEFAULT 2,
    start_date     INTEGER,
    target_date    INTEGER,
    completed_at   INTEGER,
    created_at     INTEGER NOT NULL,
    sort_order     INTEGER NOT NULL DEFAULT 0,
    momentum_score REAL NOT NULL DEFAULT 0,
    momentum_state INTEGER NOT NULL DEFAULT 0,
    momentum_updated_at INTEGER
  );

  CREATE TABLE goals (
    id              TEXT PRIMARY KEY,
    title           TEXT NOT NULL,
    detail          TEXT NOT NULL DEFAULT '',
    motivation      TEXT NOT NULL DEFAULT '',
    kind            TEXT NOT NULL DEFAULT 'completion',
    status          TEXT NOT NULL DEFAULT 'active',
    priority        INTEGER NOT NULL DEFAULT 2,
    color_token     TEXT NOT NULL DEFAULT 'lavender',
    start_date      INTEGER,
    target_date     INTEGER,
    completed_at    INTEGER,
    created_at      INTEGER NOT NULL,
    target_value    REAL,
    current_value   REAL,
    unit            TEXT NOT NULL DEFAULT '',
    manual_progress REAL
  );

  CREATE TABLE tasks (
    id                 TEXT PRIMARY KEY,
    title              TEXT NOT NULL,
    detail             TEXT NOT NULL DEFAULT '',
    status             TEXT NOT NULL DEFAULT 'inbox',
    importance         INTEGER NOT NULL DEFAULT 2,
    is_someday         INTEGER NOT NULL DEFAULT 0,
    due_date           INTEGER,
    is_hard_deadline   INTEGER NOT NULL DEFAULT 1,
    scheduled_start    INTEGER,
    scheduled_end      INTEGER,
    estimated_duration INTEGER,
    actual_duration    INTEGER,
    postponement_count INTEGER NOT NULL DEFAULT 0,
    last_postponed_at  INTEGER,
    planned_for_date   INTEGER,
    created_at         INTEGER NOT NULL,
    completed_at       INTEGER,
    archived_at        INTEGER,
    waiting_on         TEXT NOT NULL DEFAULT '',
    others_are_waiting INTEGER NOT NULL DEFAULT 0,
    url                TEXT NOT NULL DEFAULT '',
    notes              TEXT NOT NULL DEFAULT '',
    sort_order         INTEGER NOT NULL DEFAULT 0,
    signal_score       REAL NOT NULL DEFAULT 0,
    signal_band        INTEGER NOT NULL DEFAULT 1,
    signal_updated_at  INTEGER,
    manual_signal_band INTEGER,
    recurrence         TEXT,
    recurrence_start   INTEGER,
    -- Deleting a project must never destroy work the user still wants, so
    -- tasks are detached rather than removed.
    project_id         TEXT REFERENCES projects(id) ON DELETE SET NULL,
    goal_id            TEXT REFERENCES goals(id) ON DELETE SET NULL
  );

  CREATE TABLE subtasks (
    id           TEXT PRIMARY KEY,
    task_id      TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
    title        TEXT NOT NULL,
    is_complete  INTEGER NOT NULL DEFAULT 0,
    completed_at INTEGER,
    sort_order   INTEGER NOT NULL DEFAULT 0,
    created_at   INTEGER NOT NULL
  );

  CREATE TABLE task_dependencies (
    task_id         TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
    prerequisite_id TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
    PRIMARY KEY (task_id, prerequisite_id)
  );

  CREATE TABLE task_roles (
    task_id TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
    role_id TEXT NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
    PRIMARY KEY (task_id, role_id)
  );

  CREATE TABLE task_areas (
    task_id TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
    area_id TEXT NOT NULL REFERENCES areas(id) ON DELETE CASCADE,
    PRIMARY KEY (task_id, area_id)
  );

  CREATE TABLE project_roles (
    project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    role_id    TEXT NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
    PRIMARY KEY (project_id, role_id)
  );

  CREATE TABLE project_areas (
    project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    area_id    TEXT NOT NULL REFERENCES areas(id) ON DELETE CASCADE,
    PRIMARY KEY (project_id, area_id)
  );

  CREATE TABLE goal_projects (
    goal_id    TEXT NOT NULL REFERENCES goals(id) ON DELETE CASCADE,
    project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    PRIMARY KEY (goal_id, project_id)
  );

  CREATE TABLE milestones (
    id           TEXT PRIMARY KEY,
    title        TEXT NOT NULL,
    detail       TEXT NOT NULL DEFAULT '',
    target_date  INTEGER,
    completed_at INTEGER,
    importance   INTEGER NOT NULL DEFAULT 2,
    sort_order   INTEGER NOT NULL DEFAULT 0,
    created_at   INTEGER NOT NULL,
    project_id   TEXT REFERENCES projects(id) ON DELETE CASCADE,
    goal_id      TEXT REFERENCES goals(id) ON DELETE CASCADE
  );

  CREATE TABLE kpis (
    id           TEXT PRIMARY KEY,
    name         TEXT NOT NULL,
    detail       TEXT NOT NULL DEFAULT '',
    unit         TEXT NOT NULL DEFAULT '',
    target_value REAL NOT NULL DEFAULT 0,
    start_value  REAL NOT NULL DEFAULT 0,
    direction    TEXT NOT NULL DEFAULT 'increase',
    cadence      TEXT NOT NULL DEFAULT 'weekly',
    sort_order   INTEGER NOT NULL DEFAULT 0,
    is_active    INTEGER NOT NULL DEFAULT 1,
    created_at   INTEGER NOT NULL,
    project_id   TEXT REFERENCES projects(id) ON DELETE CASCADE,
    goal_id      TEXT REFERENCES goals(id) ON DELETE CASCADE
  );

  CREATE TABLE kpi_measurements (
    id          TEXT PRIMARY KEY,
    kpi_id      TEXT NOT NULL REFERENCES kpis(id) ON DELETE CASCADE,
    value       REAL NOT NULL,
    recorded_at INTEGER NOT NULL,
    note        TEXT NOT NULL DEFAULT ''
  );

  CREATE TABLE captures (
    id           TEXT PRIMARY KEY,
    text         TEXT NOT NULL,
    note         TEXT NOT NULL DEFAULT '',
    kind         TEXT NOT NULL DEFAULT 'unsorted',
    created_at   INTEGER NOT NULL,
    processed_at INTEGER,
    result_id    TEXT
  );

  CREATE TABLE purchases (
    id                  TEXT PRIMARY KEY,
    name                TEXT NOT NULL,
    detail              TEXT NOT NULL DEFAULT '',
    vendor              TEXT NOT NULL DEFAULT '',
    url                 TEXT NOT NULL DEFAULT '',
    unit_price          INTEGER NOT NULL DEFAULT 0,
    quantity            INTEGER NOT NULL DEFAULT 1,
    estimated_tax       INTEGER NOT NULL DEFAULT 0,
    estimated_shipping  INTEGER NOT NULL DEFAULT 0,
    currency_code       TEXT NOT NULL DEFAULT 'USD',
    status              INTEGER NOT NULL DEFAULT 0,
    necessity           INTEGER NOT NULL DEFAULT 0,
    priority            INTEGER NOT NULL DEFAULT 2,
    category            TEXT NOT NULL DEFAULT '',
    target_purchase_date INTEGER,
    purchased_at        INTEGER,
    created_at          INTEGER NOT NULL,
    notes               TEXT NOT NULL DEFAULT '',
    sort_order          INTEGER NOT NULL DEFAULT 0,
    project_id          TEXT REFERENCES projects(id) ON DELETE SET NULL
  );

  CREATE TABLE recurring_costs (
    id         TEXT PRIMARY KEY,
    name       TEXT NOT NULL,
    detail     TEXT NOT NULL DEFAULT '',
    amount     INTEGER NOT NULL DEFAULT 0,
    cadence    INTEGER NOT NULL DEFAULT 2,
    currency_code TEXT NOT NULL DEFAULT 'USD',
    is_active  INTEGER NOT NULL DEFAULT 1,
    start_date INTEGER,
    end_date   INTEGER,
    created_at INTEGER NOT NULL,
    project_id TEXT REFERENCES projects(id) ON DELETE CASCADE
  );

  CREATE TABLE daily_plans (
    id           TEXT PRIMARY KEY,
    date         INTEGER NOT NULL UNIQUE,
    intention    TEXT NOT NULL DEFAULT '',
    notes        TEXT NOT NULL DEFAULT '',
    created_at   INTEGER NOT NULL,
    completed_at INTEGER,
    is_rest_day  INTEGER NOT NULL DEFAULT 0
  );

  CREATE TABLE daily_plan_entries (
    id         TEXT PRIMARY KEY,
    plan_id    TEXT NOT NULL REFERENCES daily_plans(id) ON DELETE CASCADE,
    task_id    TEXT REFERENCES tasks(id) ON DELETE CASCADE,
    slot       TEXT NOT NULL DEFAULT 'bigThree',
    sort_order INTEGER NOT NULL DEFAULT 0,
    label      TEXT NOT NULL DEFAULT ''
  );

  CREATE TABLE weekly_plans (
    id           TEXT PRIMARY KEY,
    week_start   INTEGER NOT NULL UNIQUE,
    intention    TEXT NOT NULL DEFAULT '',
    notes        TEXT NOT NULL DEFAULT '',
    created_at   INTEGER NOT NULL,
    completed_at INTEGER
  );

  CREATE TABLE weekly_plan_entries (
    id         TEXT PRIMARY KEY,
    plan_id    TEXT NOT NULL REFERENCES weekly_plans(id) ON DELETE CASCADE,
    title      TEXT NOT NULL,
    kind       TEXT NOT NULL DEFAULT 'outcome',
    sort_order INTEGER NOT NULL DEFAULT 0,
    completed_at INTEGER,
    task_id    TEXT REFERENCES tasks(id) ON DELETE SET NULL,
    project_id TEXT REFERENCES projects(id) ON DELETE SET NULL,
    goal_id    TEXT REFERENCES goals(id) ON DELETE SET NULL
  );

  CREATE TABLE weekly_reviews (
    id           TEXT PRIMARY KEY,
    week_start   INTEGER NOT NULL UNIQUE,
    created_at   INTEGER NOT NULL,
    completed_at INTEGER,
    snapshot     TEXT
  );

  CREATE TABLE review_answers (
    id         TEXT PRIMARY KEY,
    review_id  TEXT NOT NULL REFERENCES weekly_reviews(id) ON DELETE CASCADE,
    prompt     TEXT NOT NULL,
    text       TEXT NOT NULL DEFAULT '',
    created_at INTEGER NOT NULL
  );

  CREATE TABLE time_blocks (
    id           TEXT PRIMARY KEY,
    title        TEXT NOT NULL,
    start_date   INTEGER NOT NULL,
    end_date     INTEGER NOT NULL,
    kind         TEXT NOT NULL DEFAULT 'focus',
    notes        TEXT NOT NULL DEFAULT '',
    created_at   INTEGER NOT NULL,
    calendar_event_id TEXT,
    task_id      TEXT REFERENCES tasks(id) ON DELETE CASCADE,
    project_id   TEXT REFERENCES projects(id) ON DELETE SET NULL
  );

  CREATE TABLE habits (
    id               TEXT PRIMARY KEY,
    title            TEXT NOT NULL,
    detail           TEXT NOT NULL DEFAULT '',
    symbol           TEXT NOT NULL DEFAULT 'repeat',
    color_token      TEXT NOT NULL DEFAULT 'mint',
    target_per_period INTEGER NOT NULL DEFAULT 1,
    is_active        INTEGER NOT NULL DEFAULT 1,
    sort_order       INTEGER NOT NULL DEFAULT 0,
    created_at       INTEGER NOT NULL,
    role_id          TEXT REFERENCES roles(id) ON DELETE SET NULL,
    area_id          TEXT REFERENCES areas(id) ON DELETE SET NULL
  );

  CREATE TABLE habit_completions (
    id           TEXT PRIMARY KEY,
    habit_id     TEXT NOT NULL REFERENCES habits(id) ON DELETE CASCADE,
    completed_at INTEGER NOT NULL
  );

  -- History is append-only and denormalised on purpose: deleting a project
  -- must not rewrite the record of what the user actually did, and a review
  -- read months later should still show what they saw.
  CREATE TABLE activity (
    id             TEXT PRIMARY KEY,
    kind           TEXT NOT NULL,
    occurred_at    INTEGER NOT NULL,
    title          TEXT NOT NULL DEFAULT '',
    project_name   TEXT NOT NULL DEFAULT '',
    color_token    TEXT NOT NULL DEFAULT 'slate',
    signal_score   REAL NOT NULL DEFAULT 0,
    signal_band    INTEGER NOT NULL DEFAULT 1,
    duration       INTEGER NOT NULL DEFAULT 0,
    experience     INTEGER NOT NULL DEFAULT 0,
    priority       INTEGER NOT NULL DEFAULT 2,
    progress_delta REAL NOT NULL DEFAULT 0,
    is_intentional INTEGER NOT NULL DEFAULT 0,
    task_id        TEXT,
    project_id     TEXT,
    goal_id        TEXT,
    kpi_id         TEXT,
    milestone_id   TEXT,
    spoke_ids      TEXT NOT NULL DEFAULT ''
  );

  CREATE TABLE gamification (
    id                TEXT PRIMARY KEY,
    total_experience  INTEGER NOT NULL DEFAULT 0,
    current_streak    INTEGER NOT NULL DEFAULT 0,
    best_streak       INTEGER NOT NULL DEFAULT 0,
    protected_days    INTEGER NOT NULL DEFAULT 0,
    last_meaningful_day INTEGER,
    updated_at        INTEGER NOT NULL
  );

  CREATE TABLE achievements (
    id          TEXT PRIMARY KEY,
    key         TEXT NOT NULL UNIQUE,
    title       TEXT NOT NULL,
    detail      TEXT NOT NULL DEFAULT '',
    symbol      TEXT NOT NULL DEFAULT 'trophy',
    unlocked_at INTEGER NOT NULL
  );

  CREATE TABLE notification_prefs (
    kind       TEXT PRIMARY KEY,
    is_enabled INTEGER NOT NULL DEFAULT 0,
    hour       INTEGER NOT NULL DEFAULT 8,
    minute     INTEGER NOT NULL DEFAULT 0,
    weekday    INTEGER NOT NULL DEFAULT 1
  );

  CREATE INDEX idx_tasks_status ON tasks(status);
  CREATE INDEX idx_tasks_project ON tasks(project_id);
  CREATE INDEX idx_tasks_due ON tasks(due_date);
  CREATE INDEX idx_tasks_signal ON tasks(signal_score DESC);
  CREATE INDEX idx_activity_occurred ON activity(occurred_at DESC);
  CREATE INDEX idx_activity_project ON activity(project_id, occurred_at DESC);
  CREATE INDEX idx_measurements_kpi ON kpi_measurements(kpi_id, recorded_at);
  CREATE INDEX idx_time_blocks_start ON time_blocks(start_date);
  `,

  // 2 - Everything hangs off a project.
  //
  // Ideas had no table at all, so an idea captured in the inbox could only
  // ever become something else or be deleted. Goals reach their parent
  // through a new column rather than the existing `goal_projects` join: that
  // join means "projects serving this goal", which is the opposite direction,
  // and overloading it would make the weekly review's "what it's all for"
  // read rows that mean two different things.
  `
  CREATE TABLE ideas (
    id          TEXT PRIMARY KEY,
    title       TEXT NOT NULL,
    detail      TEXT NOT NULL DEFAULT '',
    status      TEXT NOT NULL DEFAULT 'notStarted',
    color_token TEXT NOT NULL DEFAULT 'yellow',
    created_at  INTEGER NOT NULL,
    project_id  TEXT REFERENCES projects(id) ON DELETE SET NULL
  );

  ALTER TABLE goals ADD COLUMN project_id TEXT REFERENCES projects(id) ON DELETE SET NULL;

  CREATE INDEX idx_ideas_project ON ideas(project_id);
  CREATE INDEX idx_goals_project ON goals(project_id);
  `,
];

/**
 * Brings a database up to the current schema.
 *
 * Idempotent: it reads `user_version` and applies only what is missing, so it
 * is safe to call on every launch.
 */
export async function migrate(db: SqlDatabase): Promise<number> {
  await db.execute('PRAGMA foreign_keys = ON;');

  const row = await db.get<{ user_version: number }>('PRAGMA user_version;');
  const current = row?.user_version ?? 0;

  for (let version = current; version < MIGRATIONS.length; version += 1) {
    await db.execute(MIGRATIONS[version]);
    // PRAGMA does not accept bound parameters, and the value is a loop
    // counter rather than anything user-supplied.
    await db.execute(`PRAGMA user_version = ${version + 1};`);
  }
  return MIGRATIONS.length;
}
