import React, { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Pressable, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import { Chip, Row, Txt } from './primitives';
import { SignalBadge } from './signal';
import { useReduceMotion } from './motion';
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

/**
 * The tick.
 *
 * Finishing something is the one moment in this app worth celebrating in
 * motion, so the fill springs in and a ring pushes out from under it. Two
 * details make it feel like the app is keeping up with the user:
 *
 * - It fills on touch, not on the database round trip. The write and reload
 *   take a beat, and a tick that lags feels broken.
 * - It plays even when the row is about to leave the list, because the burst
 *   is what tells you the tap landed.
 */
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
  const reduceMotion = useReduceMotion();

  // Held only until the real value arrives, then dropped so the row is never
  // left showing something the database disagrees with.
  const [optimistic, setOptimistic] = useState<boolean | null>(null);
  useEffect(() => setOptimistic(null), [checked]);
  const shown = optimistic ?? checked;

  const fill = useRef(new Animated.Value(shown ? 1 : 0)).current;
  const burst = useRef(new Animated.Value(0)).current;
  const previous = useRef(shown);

  useEffect(() => {
    if (previous.current === shown) return;
    previous.current = shown;

    if (reduceMotion) {
      fill.setValue(shown ? 1 : 0);
      burst.setValue(0);
      return;
    }

    if (shown) {
      burst.setValue(0);
      Animated.parallel([
        // Overshoots on purpose: the tick lands with a little weight.
        Animated.spring(fill, { toValue: 1, useNativeDriver: true, friction: 4, tension: 220 }),
        Animated.timing(burst, {
          toValue: 1, duration: 420, easing: Easing.out(Easing.quad), useNativeDriver: true,
        }),
      ]).start();
    } else {
      // Undoing is not an achievement, so it just goes.
      Animated.timing(fill, { toValue: 0, duration: 140, useNativeDriver: true }).start();
      burst.setValue(0);
    }
  }, [shown, reduceMotion, fill, burst]);

  return (
    <Pressable
      onPress={() => {
        setOptimistic(!shown);
        onPress();
      }}
      accessibilityRole="checkbox"
      accessibilityState={{ checked }}
      accessibilityLabel={checked ? 'Mark not done' : 'Mark done'}
      hitSlop={10}
      style={{ width: 28, height: HIT_SIZE, alignItems: 'center', justifyContent: 'center' }}
    >
      <View style={{ width: 26, height: 26, alignItems: 'center', justifyContent: 'center' }}>
        <Animated.View
          pointerEvents="none"
          style={{
            position: 'absolute',
            width: 22, height: 22, borderRadius: 11,
            borderWidth: 2, borderColor: color,
            opacity: burst.interpolate({
              inputRange: [0, 0.12, 1], outputRange: [0, 0.85, 0], extrapolate: 'clamp',
            }),
            transform: [
              { scale: burst.interpolate({ inputRange: [0, 1], outputRange: [0.9, 2.2] }) },
            ],
          }}
        />

        <View
          style={{
            width: 22, height: 22, borderRadius: 11,
            borderWidth: 2, borderColor: theme.color.textTertiary,
          }}
        />

        <Animated.View
          pointerEvents="none"
          style={{
            position: 'absolute',
            width: 22, height: 22, borderRadius: 11,
            backgroundColor: color,
            alignItems: 'center', justifyContent: 'center',
            opacity: fill.interpolate({ inputRange: [0, 1], outputRange: [0, 1], extrapolate: 'clamp' }),
            transform: [{ scale: fill }],
          }}
        >
          <Animated.Text
            style={{
              color: '#FFFFFF',
              fontSize: theme.font.caption,
              fontWeight: '900',
              transform: [
                { scale: fill.interpolate({ inputRange: [0, 0.5, 1], outputRange: [0.3, 1.2, 1] }) },
              ],
            }}
          >
            ✓
          </Animated.Text>
        </Animated.View>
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
  const reduceMotion = useReduceMotion();
  const isComplete = task.status === 'completed';
  const isOverdue =
    !isComplete && task.dueDate != null && task.dueDate.getTime() < Date.now();

  // The row settles back once it is done: it stays readable, but it stops
  // competing with the work that is still open.
  const settle = useRef(new Animated.Value(isComplete ? 1 : 0)).current;
  useEffect(() => {
    if (reduceMotion) {
      settle.setValue(isComplete ? 1 : 0);
      return;
    }
    Animated.timing(settle, {
      toValue: isComplete ? 1 : 0,
      duration: 260,
      easing: Easing.out(Easing.quad),
      useNativeDriver: true,
    }).start();
  }, [isComplete, reduceMotion, settle]);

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

      <Animated.View
        style={{
          flex: 1,
          gap: theme.spacing.xs,
          paddingVertical: theme.spacing.s,
          opacity: settle.interpolate({ inputRange: [0, 1], outputRange: [1, 0.55] }),
        }}
      >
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
      </Animated.View>

      {!isComplete ? (
        <View style={{ paddingTop: theme.spacing.m }}>
          <SignalBadge band={task.signalBand} variant="dot" isOverridden={task.manualSignalBand != null} />
        </View>
      ) : null}
    </Pressable>
  );
}
