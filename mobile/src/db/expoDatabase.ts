import * as SQLite from 'expo-sqlite';
import type { SqlDatabase, SqlParam } from './adapter';
import { migrate } from './schema';

/** `expo-sqlite` behind the shared database interface. */
class ExpoDatabase implements SqlDatabase {
  constructor(private readonly db: SQLite.SQLiteDatabase) {}

  async execute(sql: string): Promise<void> {
    await this.db.execAsync(sql);
  }

  async run(sql: string, params: SqlParam[] = []): Promise<void> {
    await this.db.runAsync(sql, params);
  }

  async all<T>(sql: string, params: SqlParam[] = []): Promise<T[]> {
    return (await this.db.getAllAsync(sql, params)) as T[];
  }

  async get<T>(sql: string, params: SqlParam[] = []): Promise<T | null> {
    return ((await this.db.getFirstAsync(sql, params)) as T | null) ?? null;
  }

  async transaction<T>(work: () => Promise<T>): Promise<T> {
    let result!: T;
    await this.db.withTransactionAsync(async () => {
      result = await work();
    });
    return result;
  }
}

let instance: SqlDatabase | null = null;

/**
 * Opens the on-device database and brings it up to date.
 *
 * Cached, because opening twice would give two handles to the same file and
 * make write ordering unpredictable.
 */
export async function openDatabase(name = 'spoken.db'): Promise<SqlDatabase> {
  if (instance) return instance;
  const native = await SQLite.openDatabaseAsync(name);
  const db = new ExpoDatabase(native);
  await migrate(db);
  instance = db;
  return db;
}

/** Test seam: lets a suite swap in an in-memory database. */
export function setDatabaseForTesting(db: SqlDatabase | null): void {
  instance = db;
}
