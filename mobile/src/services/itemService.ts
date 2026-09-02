import type { SqlDatabase } from '@/db/adapter';
import {
  allGoals, allProjects, createGoal, createProject, deleteGoal, deleteProject,
  getGoal, getProject, setGoalParent, setGoalStatus, setProjectStatus,
} from '@/db/repositories/catalog';
import {
  allIdeas, createIdea, deleteIdea, getIdea, ideasForProject, updateIdea,
} from '@/db/repositories/ideas';
import {
  allPurchases, createPurchase, deletePurchase, getPurchase, markPurchased,
  purchasesForProject, updatePurchase,
} from '@/db/repositories/purchases';
import { allTasks, deleteTask, getTask, tasksForProject, updateTask } from '@/db/repositories/tasks';
import { addTask } from './taskService';
import {
  goalStatusToItem, itemStatusToGoal, itemStatusToProject, itemStatusToPurchase,
  itemStatusToTask, projectStatusToItem, purchaseStatusToItem, taskStatusToItem,
  type ItemStatus, type ItemType,
} from '@/domain/items/item';
import { PurchaseStatus } from '@/domain/purchasing/purchasing';

/**
 * One item, seen through the shared vocabulary.
 *
 * Deliberately thin. It carries what a list row and a dropdown need and no
 * more; a screen that wants a task's due date or a purchase's price still
 * loads the real record.
 */
export interface ItemRef {
  id: string;
  type: ItemType;
  title: string;
  detail: string;
  status: ItemStatus;
  colorToken: string;
  /** The project it is filed under. Always null for a project. */
  parentId: string | null;
}

export function itemRoute(item: { type: ItemType; id: string }): string {
  return `/${item.type}/${item.id}`;
}

export interface NewItemInput {
  type: ItemType;
  title: string;
  detail?: string;
  status?: ItemStatus;
  /** Ignored for projects, which sit at the top of the tree. */
  parentId?: string | null;
}

/**
 * Creates the real record straight away.
 *
 * There is no staging step: choosing "Task" in the create sheet makes a task,
 * not a note that later has to be turned into one. The inbox still exists for
 * thoughts that genuinely have no type yet, which is a different thing.
 */
export async function createItem(db: SqlDatabase, input: NewItemInput): Promise<ItemRef> {
  const title = input.title.trim();
  const detail = input.detail?.trim() ?? '';
  const status = input.status ?? 'notStarted';
  const parentId = input.type === 'project' ? null : (input.parentId ?? null);

  switch (input.type) {
    case 'project': {
      const id = await createProject(db, {
        name: title, detail, status: itemStatusToProject(status),
      });
      return { id, type: 'project', title, detail, status, colorToken: 'blue', parentId: null };
    }
    case 'task': {
      const task = await addTask(db, {
        title, detail, status: itemStatusToTask(status), projectId: parentId,
      });
      return {
        id: task.id, type: 'task', title, detail, status, colorToken: 'blue', parentId,
      };
    }
    case 'goal': {
      const id = await createGoal(db, {
        title, detail, status: itemStatusToGoal(status), projectId: parentId,
      });
      return { id, type: 'goal', title, detail, status, colorToken: 'lavender', parentId };
    }
    case 'purchase': {
      const id = await createPurchase(db, {
        name: title, detail, status: itemStatusToPurchase(status), projectId: parentId,
      });
      return { id, type: 'purchase', title, detail, status, colorToken: 'peach', parentId };
    }
    case 'idea': {
      const id = await createIdea(db, { title, detail, status, projectId: parentId });
      return { id, type: 'idea', title, detail, status, colorToken: 'yellow', parentId };
    }
  }
}

/** Everything filed under a project, in the order a person would scan it. */
export async function itemsForParent(db: SqlDatabase, projectId: string): Promise<ItemRef[]> {
  const [tasks, goals, purchases, ideas] = await Promise.all([
    tasksForProject(db, projectId),
    allGoals(db),
    purchasesForProject(db, projectId),
    ideasForProject(db, projectId),
  ]);

  return [
    ...goals.filter((goal) => goal.projectId === projectId).map(goalRef),
    ...tasks.map(taskRef),
    ...purchases.map(purchaseRef),
    ...ideas.map(ideaRef),
  ];
}

export async function loadItem(
  db: SqlDatabase,
  type: ItemType,
  id: string,
): Promise<ItemRef | null> {
  switch (type) {
    case 'project': {
      const project = await getProject(db, id);
      return project ? projectRef(project) : null;
    }
    case 'task': {
      const task = await getTask(db, id);
      return task ? taskRef(task) : null;
    }
    case 'goal': {
      const goal = await getGoal(db, id);
      return goal ? goalRef(goal) : null;
    }
    case 'purchase': {
      const purchase = await getPurchase(db, id);
      return purchase ? purchaseRef(purchase) : null;
    }
    case 'idea': {
      const idea = await getIdea(db, id);
      return idea ? ideaRef(idea) : null;
    }
  }
}

/** Everything that could be a parent. Only projects qualify. */
export async function parentOptions(db: SqlDatabase): Promise<ItemRef[]> {
  return (await allProjects(db)).map(projectRef);
}

/**
 * Moves an item to a stage.
 *
 * Coming back from three shared stages into a type's own richer status is
 * lossy, so nothing is written when the stage has not actually changed - a
 * purchase already "ordered" must not be knocked back to "planned" by a
 * re-save that meant nothing.
 */
export async function setItemStatus(
  db: SqlDatabase,
  item: ItemRef,
  status: ItemStatus,
  at: Date = new Date(),
): Promise<void> {
  if (item.status === status) return;

  switch (item.type) {
    case 'project':
      await setProjectStatus(db, item.id, itemStatusToProject(status), at);
      return;
    case 'task':
      await updateTask(db, item.id, {
        status: itemStatusToTask(status),
        completedAt: status === 'done' ? at : null,
      });
      return;
    case 'goal':
      await setGoalStatus(db, item.id, itemStatusToGoal(status), at);
      return;
    case 'purchase':
      if (status === 'done') {
        await markPurchased(db, item.id, at);
        return;
      }
      await updatePurchase(db, item.id, { status: itemStatusToPurchase(status) });
      return;
    case 'idea':
      await updateIdea(db, item.id, { status });
  }
}

export async function setItemParent(
  db: SqlDatabase,
  item: ItemRef,
  projectId: string | null,
): Promise<void> {
  switch (item.type) {
    // A project cannot be filed under anything: it is the top of the tree.
    case 'project':
      return;
    case 'task':
      await updateTask(db, item.id, { projectId });
      return;
    case 'goal':
      await setGoalParent(db, item.id, projectId);
      return;
    case 'purchase':
      await updatePurchase(db, item.id, { projectId });
      return;
    case 'idea':
      await updateIdea(db, item.id, { projectId });
  }
}

export async function deleteItem(db: SqlDatabase, item: ItemRef): Promise<void> {
  switch (item.type) {
    case 'project': return deleteProject(db, item.id);
    case 'task': return deleteTask(db, item.id);
    case 'goal': return deleteGoal(db, item.id);
    case 'purchase': return deletePurchase(db, item.id);
    case 'idea': return deleteIdea(db, item.id);
  }
}

/** Items with no project yet — the loose ends a project view cannot show. */
export async function unparentedItems(db: SqlDatabase): Promise<ItemRef[]> {
  const [tasks, goals, purchases, ideas] = await Promise.all([
    allTasks(db), allGoals(db), allPurchases(db), allIdeas(db),
  ]);

  return [
    ...goals.filter((goal) => goal.projectId == null).map(goalRef),
    ...tasks.filter((task) => task.projectId == null).map(taskRef),
    ...purchases.filter((purchase) => purchase.projectId == null).map(purchaseRef),
    ...ideas.filter((idea) => idea.projectId == null).map(ideaRef),
  ];
}

// MARK: - Shapes

type ProjectRow = Awaited<ReturnType<typeof getProject>>;
type TaskRow = Awaited<ReturnType<typeof getTask>>;
type GoalRow = Awaited<ReturnType<typeof getGoal>>;
type PurchaseRow = Awaited<ReturnType<typeof getPurchase>>;
type IdeaRow = Awaited<ReturnType<typeof getIdea>>;

function projectRef(project: NonNullable<ProjectRow>): ItemRef {
  return {
    id: project.id,
    type: 'project',
    title: project.name,
    detail: project.detail,
    status: projectStatusToItem(project.status),
    colorToken: project.colorToken,
    parentId: null,
  };
}

function taskRef(task: NonNullable<TaskRow>): ItemRef {
  return {
    id: task.id,
    type: 'task',
    title: task.title,
    detail: task.detail,
    status: taskStatusToItem(task.status),
    colorToken: 'blue',
    parentId: task.projectId,
  };
}

function goalRef(goal: NonNullable<GoalRow>): ItemRef {
  return {
    id: goal.id,
    type: 'goal',
    title: goal.title,
    detail: goal.detail,
    status: goalStatusToItem(goal.status),
    colorToken: goal.colorToken,
    parentId: goal.projectId,
  };
}

function purchaseRef(purchase: NonNullable<PurchaseRow>): ItemRef {
  return {
    id: purchase.id,
    type: 'purchase',
    title: purchase.name,
    detail: purchase.detail,
    status: purchaseStatusToItem(purchase.status as PurchaseStatus),
    colorToken: 'peach',
    parentId: purchase.projectId,
  };
}

function ideaRef(idea: NonNullable<IdeaRow>): ItemRef {
  return {
    id: idea.id,
    type: 'idea',
    title: idea.title,
    detail: idea.detail,
    status: idea.status,
    colorToken: idea.colorToken,
    parentId: idea.projectId,
  };
}
