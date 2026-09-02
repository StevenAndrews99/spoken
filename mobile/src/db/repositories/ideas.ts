import type { SqlDatabase } from '../adapter';
import { newId } from '../ids';
import { toIdea, type Row } from '../mappers';
import type { Idea } from '../models';
import type { ItemStatus } from '@/domain/items/item';

export async function allIdeas(db: SqlDatabase): Promise<Idea[]> {
  const rows = await db.all<Row>('SELECT * FROM ideas ORDER BY created_at DESC');
  return rows.map(toIdea);
}

export async function getIdea(db: SqlDatabase, id: string): Promise<Idea | null> {
  const row = await db.get<Row>('SELECT * FROM ideas WHERE id = ?', [id]);
  return row ? toIdea(row) : null;
}

export async function ideasForProject(db: SqlDatabase, projectId: string): Promise<Idea[]> {
  const rows = await db.all<Row>(
    'SELECT * FROM ideas WHERE project_id = ? ORDER BY created_at DESC', [projectId],
  );
  return rows.map(toIdea);
}

export interface IdeaInput {
  title: string;
  detail?: string;
  status?: ItemStatus;
  colorToken?: string;
  projectId?: string | null;
}

export async function createIdea(db: SqlDatabase, input: IdeaInput): Promise<string> {
  const id = newId();
  await db.run(
    `INSERT INTO ideas (id, title, detail, status, color_token, created_at, project_id)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      input.title,
      input.detail ?? '',
      input.status ?? 'notStarted',
      input.colorToken ?? 'yellow',
      Date.now(),
      input.projectId ?? null,
    ],
  );
  return id;
}

export async function updateIdea(
  db: SqlDatabase,
  id: string,
  changes: Partial<{
    title: string;
    detail: string;
    status: ItemStatus;
    colorToken: string;
    projectId: string | null;
  }>,
): Promise<void> {
  const columns: Record<string, unknown> = {
    title: changes.title,
    detail: changes.detail,
    status: changes.status,
    color_token: changes.colorToken,
    project_id: 'projectId' in changes ? changes.projectId : undefined,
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
  await db.run(`UPDATE ideas SET ${assignments.join(', ')} WHERE id = ?`, params);
}

export async function deleteIdea(db: SqlDatabase, id: string): Promise<void> {
  await db.run('DELETE FROM ideas WHERE id = ?', [id]);
}
