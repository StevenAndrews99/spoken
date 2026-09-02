import { describe, expect, test } from 'vitest';
import { openTestDatabase } from './nodeDatabase';
import { MIGRATIONS, migrate } from './schema';

describe('Schema', () => {
  test('migrations apply cleanly and record their version', async () => {
    const db = await openTestDatabase();
    const row = await db.get<{ user_version: number }>('PRAGMA user_version;');
    expect(row?.user_version).toBe(MIGRATIONS.length);
  });

  test('migrating twice is a no-op', async () => {
    const db = await openTestDatabase();
    await expect(migrate(db)).resolves.toBe(MIGRATIONS.length);
  });

  test('every expected table exists', async () => {
    const db = await openTestDatabase();
    const rows = await db.all<{ name: string }>(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%';",
    );
    const names = new Set(rows.map((row) => row.name));

    for (const table of [
      'profile', 'roles', 'areas', 'projects', 'goals', 'tasks', 'subtasks',
      'task_dependencies', 'task_roles', 'task_areas', 'milestones', 'kpis',
      'kpi_measurements', 'captures', 'purchases', 'recurring_costs',
      'daily_plans', 'weekly_plans', 'weekly_reviews', 'time_blocks',
      'habits', 'activity', 'gamification', 'achievements', 'notification_prefs',
      'ideas',
    ]) {
      expect(names).toContain(table);
    }
  });

  /** Losing a project must not silently destroy work the user still wants. */
  test('deleting a project detaches its tasks instead of deleting them', async () => {
    const db = await openTestDatabase();
    await db.run(
      'INSERT INTO projects (id, name, created_at) VALUES (?, ?, ?)',
      ['p1', 'N3XUS', 0],
    );
    await db.run(
      'INSERT INTO tasks (id, title, created_at, project_id) VALUES (?, ?, ?, ?)',
      ['t1', 'Finalise pricing', 0, 'p1'],
    );

    await db.run('DELETE FROM projects WHERE id = ?', ['p1']);

    const task = await db.get<{ id: string; project_id: string | null }>(
      'SELECT id, project_id FROM tasks WHERE id = ?',
      ['t1'],
    );
    expect(task).not.toBeNull();
    expect(task?.project_id).toBeNull();
  });

  /** Things a task genuinely owns should go with it. */
  test('deleting a task cascades to the things it owns', async () => {
    const db = await openTestDatabase();
    await db.run('INSERT INTO tasks (id, title, created_at) VALUES (?, ?, ?)', ['t1', 'A', 0]);
    await db.run(
      'INSERT INTO subtasks (id, task_id, title, created_at) VALUES (?, ?, ?, ?)',
      ['s1', 't1', 'Step', 0],
    );

    await db.run('DELETE FROM tasks WHERE id = ?', ['t1']);
    expect(await db.all('SELECT id FROM subtasks')).toHaveLength(0);
  });

  /** History has to outlive the things it refers to. */
  test('activity records survive deletion of what they refer to', async () => {
    const db = await openTestDatabase();
    await db.run('INSERT INTO projects (id, name, created_at) VALUES (?, ?, ?)', ['p1', 'N3XUS', 0]);
    await db.run(
      'INSERT INTO activity (id, kind, occurred_at, title, project_name, project_id) VALUES (?, ?, ?, ?, ?, ?)',
      ['a1', 'taskCompleted', 0, 'Wrote the pricing page', 'N3XUS', 'p1'],
    );

    await db.run('DELETE FROM projects WHERE id = ?', ['p1']);

    const record = await db.get<{ title: string; project_name: string }>(
      'SELECT title, project_name FROM activity WHERE id = ?',
      ['a1'],
    );
    expect(record?.title).toBe('Wrote the pricing page');
    expect(record?.project_name).toBe('N3XUS');
  });

  test('a transaction rolls back on failure', async () => {
    const db = await openTestDatabase();
    await expect(
      db.transaction(async () => {
        await db.run('INSERT INTO roles (id, name, created_at) VALUES (?, ?, ?)', ['r1', 'X', 0]);
        throw new Error('boom');
      }),
    ).rejects.toThrow('boom');

    expect(await db.all('SELECT id FROM roles')).toHaveLength(0);
  });
});
