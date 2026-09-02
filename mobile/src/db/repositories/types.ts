import type { SignalBand } from '@/domain/signal/band';
import type { Priority } from '@/domain/core/priority';
import type { ActivityKind } from '../models';

export interface ActivityInput {
  kind: ActivityKind;
  title: string;
  occurredAt?: Date;
  projectName?: string;
  colorToken?: string;
  signalScore?: number;
  signalBand?: SignalBand;
  /** Seconds. */
  duration?: number;
  experience?: number;
  priority?: Priority;
  progressDelta?: number;
  isIntentionalTime?: boolean;
  taskId?: string | null;
  projectId?: string | null;
  goalId?: string | null;
  kpiId?: string | null;
  milestoneId?: string | null;
  spokeIds?: string[];
}

export interface AchievementRecordInput {
  key: string;
  title: string;
  detail?: string;
  symbol?: string;
}
