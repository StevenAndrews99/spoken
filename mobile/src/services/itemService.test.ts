import { beforeEach, describe, expect, test } from 'vitest';
import type { SqlDatabase } from '@/db/adapter';
import { openTestDatabase } from '@/db/nodeDatabase';
import { ensureProfile, getGoal, getProject } from '@/db/repositories/catalog';
import { getIdea } from '@/db/repositories/ideas';
import { getPurchase } from '@/db/repositories/purchases';
import { getTask } from '@/db/repositories/tasks';
import {
  createItem, itemRoute, itemsForParent, loadItem, setItemParent, setItemStatus,
  todaysAgenda, unparentedItems,
} from './itemService';
import { ITEM_TYPES, type ItemStatus, type ItemType } from '@/domain/items/item';
import { PurchaseStatus } from '@/domain/purchasing/purchasing';

let db: SqlDatabase;
const now = new Date(2026, 4, 12, 10, 0, 0);

beforeEach(async () => {
  db = await openTestDatabase();
  await ensureProfile(db);
});

describe('Creating items', () => {
  test('every type creates its real record straight away, with no staging step', async () => {
    for (const type of ITEM_TYPES) {
      const created = await createItem(db, { type, title: `A ${type}`, detail: 'why' });

      expect(created.type).toBe(type);
      expect(created.title).toBe(`A ${type}`);

      const loaded = await loadItem(db, type, created.id);
      expect(loaded?.title).toBe(`A ${type}`);
      expect(loaded?.detail).toBe('why');
    }
  });

  test('a project cannot be filed under another project', async () => {
    const parent = await createItem(db, { type: 'project', title: 'eBay' });
    const child = await createItem(db, { type: 'project', title: 'Other', parentId: parent.id });

    expect(child.parentId).toBeNull();
    await setItemParent(db, child, parent.id);
    expect((await loadItem(db, 'project', child.id))?.parentId).toBeNull();
  });

  test('the title is trimmed once, at the boundary', async () => {
    const created = await createItem(db, { type: 'task', title: '  Pack the boxes  ' });
    expect((await getTask(db, created.id))?.title).toBe('Pack the boxes');
  });
});

describe('The project hierarchy', () => {
  test('a project lists every kind of item filed under it', async () => {
    const project = await createItem(db, { type: 'project', title: 'eBay' });

    await createItem(db, {
      type: 'task', title: 'Pack eBay packages for week 8/31/26 - 9/6/26', parentId: project.id,
    });
    await createItem(db, { type: 'goal', title: 'Clear the garage', parentId: project.id });
    await createItem(db, { type: 'purchase', title: 'Bubble wrap', parentId: project.id });
    await createItem(db, { type: 'idea', title: 'Try flat-rate boxes', parentId: project.id });
    await createItem(db, { type: 'task', title: 'Unrelated errand' });

    const children = await itemsForParent(db, project.id);

    expect(children.map((child) => child.type).sort()).toEqual(
      ['goal', 'idea', 'purchase', 'task'],
    );
    expect(children.every((child) => child.parentId === project.id)).toBe(true);
    expect(children.map((child) => child.title)).toContain(
      'Pack eBay packages for week 8/31/26 - 9/6/26',
    );
  });

  test('refiling moves an item between projects, whatever type it is', async () => {
    const first = await createItem(db, { type: 'project', title: 'eBay' });
    const second = await createItem(db, { type: 'project', title: 'Etsy' });

    const movable: ItemType[] = ['task', 'goal', 'purchase', 'idea'];
    for (const type of movable) {
      const item = await createItem(db, { type, title: `A ${type}`, parentId: first.id });
      await setItemParent(db, item, second.id);
      expect((await loadItem(db, type, item.id))?.parentId).toBe(second.id);
    }

    expect(await itemsForParent(db, first.id)).toHaveLength(0);
    expect(await itemsForParent(db, second.id)).toHaveLength(4);
  });

  test('items with no project are findable rather than lost', async () => {
    const project = await createItem(db, { type: 'project', title: 'eBay' });
    await createItem(db, { type: 'task', title: 'Filed', parentId: project.id });
    await createItem(db, { type: 'idea', title: 'Loose thought' });
    await createItem(db, { type: 'purchase', title: 'Loose purchase' });

    const unfiled = await unparentedItems(db);

    expect(unfiled.map((item) => item.title).sort()).toEqual(['Loose purchase', 'Loose thought']);
  });

  test('unfiling puts an item back on the loose pile', async () => {
    const project = await createItem(db, { type: 'project', title: 'eBay' });
    const task = await createItem(db, { type: 'task', title: 'Pack boxes', parentId: project.id });

    await setItemParent(db, task, null);

    expect(await itemsForParent(db, project.id)).toHaveLength(0);
    expect((await unparentedItems(db)).map((item) => item.title)).toContain('Pack boxes');
  });
});

  /**
   * The project screen renders open tasks in one section and everything else
   * in another. It used to build the second by excluding tasks, so a task set
   * to Done was filed under the project and shown nowhere on it.
   */
  test('a completed task is still listed under its project', async () => {
    const project = await createItem(db, { type: 'project', title: 'eBay' });
    const task = await createItem(db, {
      type: 'task', title: 'Pack eBay packages', parentId: project.id,
    });

    await setItemStatus(db, task, 'done', now);

    const children = await itemsForParent(db, project.id);
    const found = children.find((child) => child.id === task.id);
    expect(found?.status).toBe('done');
    expect(found?.parentId).toBe(project.id);
  });

describe('Status', () => {
  test('every type round-trips all three stages', async () => {
    const stages: ItemStatus[] = ['notStarted', 'inProgress', 'done'];

    for (const type of ITEM_TYPES) {
      let item = await createItem(db, { type, title: `A ${type}` });
      for (const stage of stages) {
        await setItemStatus(db, item, stage, now);
        const reloaded = await loadItem(db, type, item.id);
        expect(`${type}:${reloaded?.status}`).toBe(`${type}:${stage}`);
        item = reloaded!;
      }
    }
  });

  test('a task marked done records when, and marked open again clears it', async () => {
    const task = await createItem(db, { type: 'task', title: 'Pack boxes' });

    await setItemStatus(db, task, 'done', now);
    expect((await getTask(db, task.id))?.completedAt?.getTime()).toBe(now.getTime());

    const done = (await loadItem(db, 'task', task.id))!;
    await setItemStatus(db, done, 'inProgress', now);
    expect((await getTask(db, task.id))?.completedAt).toBeNull();
  });

  /**
   * Three shared stages cannot describe eight purchase states, so re-saving
   * the stage an item is already at must not overwrite the richer value.
   */
  test('re-saving the same stage leaves a richer underlying status alone', async () => {
    const purchase = await createItem(db, { type: 'purchase', title: 'Bubble wrap' });
    await setItemStatus(db, purchase, 'inProgress', now);

    // Something else moves it further along within the same shared stage.
    await db.run('UPDATE purchases SET status = ? WHERE id = ?', [PurchaseStatus.ordered, purchase.id]);

    const ordered = (await loadItem(db, 'purchase', purchase.id))!;
    expect(ordered.status).toBe('inProgress');

    await setItemStatus(db, ordered, 'inProgress', now);
    expect((await getPurchase(db, purchase.id))?.status).toBe(PurchaseStatus.ordered);
  });

  test('the underlying record keeps its own richer vocabulary', async () => {
    const project = await createItem(db, { type: 'project', title: 'eBay' });
    const goal = await createItem(db, { type: 'goal', title: 'Clear the garage' });
    const idea = await createItem(db, { type: 'idea', title: 'Flat-rate boxes' });

    await setItemStatus(db, project, 'done', now);
    await setItemStatus(db, goal, 'done', now);
    await setItemStatus(db, idea, 'inProgress', now);

    expect((await getProject(db, project.id))?.status).toBe('completed');
    expect((await getGoal(db, goal.id))?.status).toBe('completed');
    expect((await getIdea(db, idea.id))?.status).toBe('inProgress');
  });
});

describe("Today's agenda", () => {
  /**
   * The complaint this exists for: a new project sits at "Not started", which
   * the home screen's project list filtered out, and a new task has to
   * out-score four others to reach Today's Signal. So creating anything could
   * leave no trace on the screen the user was looking at.
   */
  test('anything created today appears, whatever its type', async () => {
    for (const type of ITEM_TYPES) {
      await createItem(db, { type, title: `A new ${type}` });
    }

    const agenda = await todaysAgenda(db);

    expect(agenda.map((item) => item.type).sort()).toEqual([...ITEM_TYPES].sort());
  });

  test('work already under way stays, however old it is', async () => {
    const task = await createItem(db, { type: 'task', title: 'Long-running thing' });
    await setItemStatus(db, task, 'inProgress', now);
    await db.run('UPDATE tasks SET created_at = ? WHERE id = ?', [
      new Date(2020, 0, 1).getTime(), task.id,
    ]);

    const agenda = await todaysAgenda(db);
    expect(agenda.map((item) => item.title)).toEqual(['Long-running thing']);
  });

  test('untouched older work drops off, so this cannot silt up into a backlog', async () => {
    const stale = await createItem(db, { type: 'task', title: 'Made last year' });
    await db.run('UPDATE tasks SET created_at = ? WHERE id = ?', [
      new Date(2020, 0, 1).getTime(), stale.id,
    ]);

    expect(await todaysAgenda(db)).toHaveLength(0);
  });

  test('finished work is gone from it', async () => {
    const task = await createItem(db, { type: 'task', title: 'Pack boxes' });
    await setItemStatus(db, task, 'done', now);

    expect(await todaysAgenda(db)).toHaveLength(0);
  });

  test('started work leads, then the newest, so what you just made is on top', async () => {
    const older = await createItem(db, { type: 'idea', title: 'Older idea' });
    await createItem(db, { type: 'task', title: 'Newest' });
    await setItemStatus(db, older, 'inProgress', now);

    const agenda = await todaysAgenda(db);
    expect(agenda.map((item) => item.title)).toEqual(['Older idea', 'Newest']);
  });

  /** Today's Signal already lists its picks; one screen must not repeat them. */
  test('excluded ids are left out', async () => {
    const task = await createItem(db, { type: 'task', title: 'Already shown above' });
    await createItem(db, { type: 'task', title: 'Not shown above' });

    const agenda = await todaysAgenda(db, { excludeIds: [task.id] });
    expect(agenda.map((item) => item.title)).toEqual(['Not shown above']);
  });
});

describe('Routing', () => {
  test('every type has a screen to open', () => {
    for (const type of ITEM_TYPES) {
      expect(itemRoute({ type, id: 'abc' })).toBe(`/${type}/abc`);
    }
  });
});
