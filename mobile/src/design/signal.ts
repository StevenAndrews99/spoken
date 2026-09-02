import { SignalBand } from '@/domain/signal/band';
import { MomentumState } from '@/domain/momentum/momentum';
import { PurchaseStatus } from '@/domain/purchasing/purchasing';
import type { ItemStatus, ItemType } from '@/domain/items/item';
import type { CaptureKind } from '@/db/models';
import type { PaletteToken } from './theme';

/**
 * How each band is coloured.
 *
 * Noise is neutral grey, never red. It is a statement about timing, not about
 * worth, and styling it as an error would curdle the whole idea.
 */
export function bandToken(band: SignalBand): PaletteToken {
  switch (band) {
    case SignalBand.critical: return 'peach';
    case SignalBand.high: return 'blue';
    case SignalBand.signal: return 'sage';
    case SignalBand.low: return 'slate';
    case SignalBand.noise: return 'slate';
    case SignalBand.someday: return 'lavender';
    default: return 'slate';
  }
}

export function momentumToken(state: MomentumState): PaletteToken {
  switch (state) {
    case MomentumState.accelerating: return 'mint';
    case MomentumState.moving: return 'sage';
    case MomentumState.steady: return 'blue';
    case MomentumState.stalling: return 'yellow';
    case MomentumState.dormant: return 'slate';
    default: return 'slate';
  }
}

export function momentumGlyph(state: MomentumState): string {
  switch (state) {
    case MomentumState.accelerating: return '▲▲';
    case MomentumState.moving: return '▲';
    case MomentumState.steady: return '=';
    case MomentumState.stalling: return '▼';
    case MomentumState.dormant: return '·';
    default: return '·';
  }
}

export function purchaseStatusToken(status: PurchaseStatus): PaletteToken {
  switch (status) {
    case PurchaseStatus.idea:
    case PurchaseStatus.researching: return 'slate';
    case PurchaseStatus.saved: return 'lavender';
    case PurchaseStatus.planned:
    case PurchaseStatus.readyToBuy: return 'blue';
    case PurchaseStatus.ordered: return 'yellow';
    case PurchaseStatus.purchased: return 'sage';
    case PurchaseStatus.canceled: return 'slate';
    default: return 'slate';
  }
}

/**
 * The colour each kind of captured thing wears.
 *
 * One mapping used by both the capture sheet and the inbox, so an item that
 * was green when it went in is still green when it comes out. Two lists that
 * happen to agree today will not agree for long.
 */
export function itemTypeToken(type: ItemType): PaletteToken {
  switch (type) {
    case 'task': return 'blue';
    case 'project': return 'sage';
    case 'goal': return 'lavender';
    case 'purchase': return 'peach';
    case 'idea': return 'yellow';
  }
}

/** Where an item sits between "not yet" and "done". */
export function itemStatusToken(status: ItemStatus): PaletteToken {
  switch (status) {
    case 'notStarted': return 'slate';
    case 'inProgress': return 'blue';
    case 'done': return 'sage';
  }
}

export function captureKindToken(kind: CaptureKind): PaletteToken {
  switch (kind) {
    case 'note': return 'clay';
    case 'unsorted': return 'slate';
    // The kinds that are also item types must not drift from them: the same
    // thing wears the same colour in the create sheet, the inbox and a
    // project's list.
    case 'task':
    case 'project':
    case 'goal':
    case 'purchase':
    case 'idea':
      return itemTypeToken(kind);
    default: return 'slate';
  }
}

export function captureKindLabel(kind: CaptureKind): string {
  switch (kind) {
    case 'task': return 'Task';
    case 'project': return 'Project';
    case 'goal': return 'Goal';
    case 'purchase': return 'Purchase';
    case 'idea': return 'Idea';
    case 'note': return 'Note';
    case 'unsorted': return 'Unsorted';
    default: return 'Unsorted';
  }
}
