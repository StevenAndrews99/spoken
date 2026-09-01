import { SignalBand } from '@/domain/signal/band';
import { MomentumState } from '@/domain/momentum/momentum';
import { PurchaseStatus } from '@/domain/purchasing/purchasing';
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
