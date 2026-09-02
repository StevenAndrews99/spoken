import { PurchaseStatus } from '@/domain/purchasing/purchasing';
import type { GoalStatus, ProjectStatus, TaskStatus } from '@/db/models';

/**
 * The five things a person can put into Spoken.
 *
 * A project sits at the top; everything else can hang off one. The types stay
 * distinct underneath — a purchase has a price and a task has a due date, and
 * flattening them into one table would cost more than it saved — but the user
 * only ever meets one vocabulary.
 */
export type ItemType = 'project' | 'task' | 'goal' | 'purchase' | 'idea';

export const ITEM_TYPES: readonly ItemType[] = ['project', 'task', 'goal', 'purchase', 'idea'];

/** Types that can be filed under a project. Projects are the top of the tree. */
export const PARENTABLE_TYPES: readonly ItemType[] = ['task', 'goal', 'purchase', 'idea'];

export function itemTypeTitle(type: ItemType): string {
  switch (type) {
    case 'project': return 'Project';
    case 'task': return 'Task';
    case 'goal': return 'Goal';
    case 'purchase': return 'Purchase';
    case 'idea': return 'Idea';
  }
}

/**
 * Three stages, and only three.
 *
 * Each type keeps its own richer status underneath — a purchase still knows
 * the difference between "ordered" and "researching" — but the shared
 * vocabulary is what appears in dropdowns, so moving anything along is the
 * same gesture wherever you are.
 */
export type ItemStatus = 'notStarted' | 'inProgress' | 'done';

export const ITEM_STATUSES: readonly ItemStatus[] = ['notStarted', 'inProgress', 'done'];

export function itemStatusTitle(status: ItemStatus): string {
  switch (status) {
    case 'notStarted': return 'Not started';
    case 'inProgress': return 'In progress';
    case 'done': return 'Done';
  }
}

// MARK: - Translation to and from each type's own status
//
// Read in one direction and written in the other, deliberately lossy on the
// way back: setting a purchase to "In progress" should not have to guess
// between planned and ordered, so it picks the least presumptuous option.

export function taskStatusToItem(status: TaskStatus): ItemStatus {
  switch (status) {
    case 'inbox': return 'notStarted';
    case 'active':
    case 'waiting': return 'inProgress';
    case 'completed':
    case 'archived': return 'done';
  }
}

export function itemStatusToTask(status: ItemStatus): TaskStatus {
  switch (status) {
    case 'notStarted': return 'inbox';
    case 'inProgress': return 'active';
    case 'done': return 'completed';
  }
}

export function projectStatusToItem(status: ProjectStatus): ItemStatus {
  switch (status) {
    case 'idea': return 'notStarted';
    case 'active':
    case 'paused': return 'inProgress';
    case 'completed':
    case 'archived': return 'done';
  }
}

export function itemStatusToProject(status: ItemStatus): ProjectStatus {
  switch (status) {
    case 'notStarted': return 'idea';
    case 'inProgress': return 'active';
    case 'done': return 'completed';
  }
}

export function goalStatusToItem(status: GoalStatus): ItemStatus {
  switch (status) {
    case 'notStarted': return 'notStarted';
    case 'active':
    case 'paused': return 'inProgress';
    case 'completed':
    case 'abandoned': return 'done';
  }
}

export function itemStatusToGoal(status: ItemStatus): GoalStatus {
  switch (status) {
    case 'notStarted': return 'notStarted';
    case 'inProgress': return 'active';
    case 'done': return 'completed';
  }
}

export function purchaseStatusToItem(status: PurchaseStatus): ItemStatus {
  switch (status) {
    case PurchaseStatus.idea:
    case PurchaseStatus.researching:
    case PurchaseStatus.saved:
      return 'notStarted';
    case PurchaseStatus.planned:
    case PurchaseStatus.readyToBuy:
    case PurchaseStatus.ordered:
      return 'inProgress';
    case PurchaseStatus.purchased:
    case PurchaseStatus.canceled:
      return 'done';
    default:
      return 'notStarted';
  }
}

export function itemStatusToPurchase(status: ItemStatus): PurchaseStatus {
  switch (status) {
    case 'notStarted': return PurchaseStatus.idea;
    case 'inProgress': return PurchaseStatus.planned;
    case 'done': return PurchaseStatus.purchased;
  }
}

/**
 * Whether a change of stage is worth writing.
 *
 * Coming back from the shared vocabulary is lossy, so a purchase already
 * "ordered" must not be knocked back to "planned" just because the row was
 * re-saved at the same stage.
 */
export function statusChanged(current: ItemStatus, next: ItemStatus): boolean {
  return current !== next;
}
