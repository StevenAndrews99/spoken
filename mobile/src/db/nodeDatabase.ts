import { DatabaseSync } from 'node:sqlite';
import type { SqlDatabase, SqlParam } from './adapter';
import { migrate } from './schema';

/**
 * Node's built-in SQLite behind the same interface, for tests.
 *
 * The point is that the schema and every query in the repositories run for
 * real on CI rather than only being read. This file is never bundled into the
 * app - nothing under `src/app` or `src/features` imports it.
 */
class NodeDatabase implements SqlDatabase {
  constructor(private readonly db: DatabaseSync) {}

  async execute(sql: string): Promise<void> {
    this.db.exec(sql);
  }

  async run(sql: string, params: SqlParam[] = []): Promise<void> {
    this.db.prepare(sql).run(...params);
  }

  async all<T>(sql: string, params: SqlParam[] = []): Promise<T[]> {
    return this.db.prepare(sql).all(...params) as T[];
  }

  async get<T>(sql: string, params: SqlParam[] = []): Promise<T | null> {
    return (this.db.prepare(sql).get(...params) as T | undefined) ?? null;
  }

  async transaction<T>(work: () => Promise<T>): Promise<T> {
    this.db.exec('BEGIN');
    try {
      const result = await work();
      this.db.exec('COMMIT');
      return result;
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
  }
}

export async function openTestDatabase(): Promise<SqlDatabase> {
  const db = new NodeDatabase(new DatabaseSync(':memory:'));
  await migrate(db);
  return db;
}
