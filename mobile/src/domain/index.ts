/**
 * The domain layer.
 *
 * Pure TypeScript: no React, no React Native, no database, no I/O. Everything
 * that decides what matters lives here, which is what makes it testable in
 * isolation and portable to any surface - the app, a widget, a server.
 */
export * from './core/priority';
export * from './core/math';
export * from './core/dates';

export * from './signal/band';
export * from './signal/input';
export * from './signal/weights';
export * from './signal/score';
export * from './signal/engine';
export * from './signal/todaysSignal';

export * from './momentum/momentum';
export * from './momentum/engine';

export * from './gamification/experience';
export * from './gamification/streaks';

export * from './analytics/signalRatio';
export * from './analytics/personalWheel';

export * from './planning/capacity';

export * from './purchasing/money';
export * from './purchasing/purchasing';
export * from './purchasing/financials';

export * from './recurrence/recurrenceRule';
