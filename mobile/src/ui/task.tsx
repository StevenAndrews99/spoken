import React from 'react';
import { Pressable, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import { Chip, Row, Txt } from './primitives';
import { SignalBadge } from './signal';
import { useTheme } from '@/state/AppProvider';
import { asToken } from '@/design/theme';
import * as Format from '@/design/format';
import { bandIsMeaningful, type SignalBand } from '@/domain/signal/band';
import type { TaskView } from '@/db/models';
import { HIT_SIZE } from '@/design/theme';

/**
 * Haptics for state changes that matter. Completing something meaningful
 * should feel different from ticking off a chore, and nothing else vibrates.
 */
export function completionHaptic(band: SignalBand): void {
  if (bandIsMeaningful(band)) {
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
  } else {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
  }
}

export function lightHaptic(): void {
  void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
}

export function Checkbox({
  checked,
  onPress,
  token = 'blue',
}: {
  checked: boolean;
  onPress: () => void;
  token?: string;
}) {
  const theme = useTheme();
  const color = theme.palette[asToken(token, 'blue')];
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="checkbox"
      accessibilityState={{ checked }}
      accessibilityLabel={checked ? 'Mark not done' : 'Mark done'}
      hitSlop={10}
      style={{ width: 28, height: HIT_SIZE, justifyContent: 'center' }}
    >
      <View
        style={{
          width: 22, height: 22, borderRadius: 11,
          borderWidth: 2,
          borderColor: checked ? color : theme.color.textTertiary,
          backgroundColor: checked ? color : 'transparent',
          alignItems: 'center', justifyContent: 'center',
        }}
      >
        {checked ? <Txt variant="caption" color="#FFFFFF" style={{ fontWeight: '900' }}>✓</Txt> : null}
      </View>
    </Pressable>
  );
}

/**
 * One task in a list.
 *
 * Shows only what is set: a bare task with a title shows a title. Due dates,
 * estimates, projects and blockers appear as they are filled in, which keeps
 * simple work looking simple.
 */
export function TaskRow({
  task,
  onToggle,
  onPress,
  showProject = true,
}: {
  task: TaskView;
  onToggle?: () => void;
  onPress?: () => void;
  showProject?: boolean;
}) {
  const theme = useTheme();
  const isComplete = task.status === 'completed';
  const isOverdue =
    !isComplete && task.dueDate != null && task.dueDate.getTime() < Date.now();

  const details: string[] = [];
  if (task.isBlocked) details.push(`Waiting on ${task.blockedByIds.length}`);
  if (task.dueDate && !isComplete) details.push(Format.relativeDay(task.dueDate));
  if (task.estimatedDuration && !isComplete) details.push(Format.duration(task.estimatedDuration));
  if (task.subtaskTotal > 0) details.push(`${task.subtaskDone}/${task.subtaskTotal}`);
  if (task.status === 'waiting' && task.waitingOn) details.push(task.waitingOn);

  const label = [
    task.title,
    isComplete ? 'completed' : null,
    task.isBlocked ? `blocked by ${task.blockedByIds.length} items` : null,
    task.project ? `in ${task.project.name}` : null,
    task.dueDate && !isComplete
      ? isOverdue
        ? `overdue, was due ${Format.relativeDay(task.dueDate)}`
        : `due ${Format.relativeDay(task.dueDate)}`
      : null,
  ].filter(Boolean).join(', ');

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityLabel={label}
      style={{ flexDirection: 'row', alignItems: 'flex-start', gap: theme.spacing.s, minHeight: HIT_SIZE }}
    >
      {onToggle ? (
        <Checkbox checked={isComplete} onPress={onToggle} token={task.project?.colorToken} />
      ) : null}

      <View style={{ flex: 1, gap: theme.spacing.xs, paddingVertical: theme.spacing.s }}>
        <Txt
          variant="body"
          tone={isComplete ? 'tertiary' : 'primary'}
          numberOfLines={2}
          style={isComplete ? { textDecorationLine: 'line-through' } : undefined}
        >
          {task.title}
        </Txt>

        {(showProject && task.project) || details.length > 0 ? (
          <Row gap={theme.spacing.s} style={{ flexWrap: 'wrap' }}>
            {showProject && task.project ? (
              <Chip label={task.project.name} token={asToken(task.project.colorToken)} />
            ) : null}
            {details.map((detail, index) => (
              <Txt
                key={`${detail}-${index}`}
                variant="caption"
                color={index === 0 && isOverdue ? theme.palette.peach : theme.color.textTertiary}
              >
                {detail}
              </Txt>
            ))}
          </Row>
        ) : null}
      </View>

      {!isComplete ? (
        <View style={{ paddingTop: theme.spacing.m }}>
          <SignalBadge band={task.signalBand} variant="dot" isOverridden={task.manualSignalBand != null} />
        </View>
      ) : null}
    </Pressable>
  );
}
