import React, { useState } from 'react';
import { Pressable, TextInput, View } from 'react-native';
import { Stack, useRouter } from 'expo-router';
import { Button, Card, Row, Screen, SectionHeader, Txt } from '@/ui/primitives';
import { SignalBadge } from '@/ui/signal';
import { lightHaptic } from '@/ui/task';
import { useApp, useQuery, useTheme } from '@/state/AppProvider';
import * as Format from '@/design/format';
import type { SqlDatabase } from '@/db/adapter';
import { allTasks, loadTaskViews } from '@/db/repositories/tasks';
import { dailyPlanEntries, dailyPlanFor } from '@/db/repositories/planning';
import { taskStatusIsOpen, type TaskView } from '@/db/models';
import { completeDailyPlan, dayCapacity, markRestDay } from '@/services/planningService';
import { capacitySummary, isOvercommitted, type CapacityReport } from '@/domain/planning/capacity';

interface Data {
  candidates: TaskView[];
  chosenIds: string[];
  intention: string;
  capacity: CapacityReport | null;
}

/**
 * Daily planning, kept to under a minute.
 *
 * The app has already done the reading — what is due, what is high signal,
 * what has slipped — so the only thing asked of the user is a decision. A
 * ritual that takes five minutes stops happening by Wednesday.
 */
export default function DailyPlanScreen() {
  const router = useRouter();
  const theme = useTheme();
  const { db, profile, refresh, celebrate } = useApp();

  const [chosen, setChosen] = useState<string[] | null>(null);
  const [intention, setIntention] = useState<string | null>(null);

  const { data } = useQuery<Data>(
    (database) => loadDaily(database, profile?.workingDayStartHour ?? 9, profile?.workingDayEndHour ?? 18),
    { candidates: [], chosenIds: [], intention: '', capacity: null },
    [profile?.workingDayStartHour],
  );

  const selected = chosen ?? data.chosenIds;
  const text = intention ?? data.intention;
  const chosenTasks = selected
    .map((id) => data.candidates.find((task) => task.id === id))
    .filter((task): task is TaskView => task != null);

  const plannedSeconds = chosenTasks.reduce(
    (sum, task) => sum + (task.estimatedDuration ?? 30 * 60), 0,
  );

  function toggle(id: string) {
    const next = selected.includes(id)
      ? selected.filter((value) => value !== id)
      : selected.length >= 3
        ? selected
        : [...selected, id];
    setChosen(next);
    lightHaptic();
  }

  async function save() {
    if (!db) return;
    const award = await completeDailyPlan(db, new Date(), text, selected);
    if (award.didLevelUp) {
      celebrate({ title: `Level ${award.newLevel}`, message: 'Planning counts too.', experience: award.amount });
    }
    refresh();
    router.back();
  }

  return (
    <>
      <Stack.Screen options={{ title: "Today's plan" }} />
      <Screen>
        <Txt variant="title">{Format.longDate(new Date())}</Txt>

        {data.capacity && isOvercommitted(data.capacity) ? (
          <View
            style={{
              padding: theme.spacing.m,
              borderRadius: theme.radius.medium,
              backgroundColor: theme.paletteSoft.peach,
            }}
          >
            <Txt variant="caption" tone="secondary">{capacitySummary(data.capacity)}</Txt>
          </View>
        ) : null}

        <TextInput
          value={text}
          onChangeText={setIntention}
          placeholder="Today's intention (optional)"
          placeholderTextColor={theme.color.textTertiary}
          multiline
          style={{
            color: theme.color.textPrimary,
            fontSize: theme.font.body,
            padding: theme.spacing.m,
            backgroundColor: theme.color.surface,
            borderRadius: theme.radius.medium,
            minHeight: 60,
          }}
        />

        <SectionHeader
          title="Today's Big 3"
          subtitle={
            chosenTasks.length === 0
              ? 'Pick up to three'
              : `${Format.duration(plannedSeconds)} in total`
          }
        />

        {chosenTasks.length === 0 ? (
          <Card>
            <Txt variant="callout" tone="secondary">
              Choose from below, or leave it empty — some days genuinely don&apos;t need three.
            </Txt>
          </Card>
        ) : (
          chosenTasks.map((task, index) => (
            <Card key={task.id} padding={theme.spacing.m}>
              <Row>
                <Txt variant="headline" color={theme.color.accent}>{index + 1}</Txt>
                <Pressable
                  style={{ flex: 1 }}
                  onPress={() => router.push(`/task/${task.id}`)}
                  accessibilityRole="button"
                  accessibilityLabel={`Open ${task.title}`}
                >
                  <Txt variant="callout">{task.title}</Txt>
                  {task.project ? (
                    <Txt variant="caption" tone="secondary">{task.project.name}</Txt>
                  ) : null}
                </Pressable>
                <Button label="Remove" onPress={() => toggle(task.id)} token="slate" />
              </Row>
            </Card>
          ))
        )}

        <SectionHeader title="Worth considering" subtitle="Ranked by signal" />
        <Card padding={theme.spacing.m}>
          {data.candidates
            .filter((task) => !selected.includes(task.id))
            .slice(0, 8)
            .map((task) => (
              <Row key={task.id} align="flex-start">
                {/* Choosing a Big 3 sometimes means checking what a task
                    involves first, so the row itself opens it. */}
                <Pressable
                  style={{ flex: 1, paddingVertical: theme.spacing.s }}
                  onPress={() => router.push(`/task/${task.id}`)}
                  accessibilityRole="button"
                  accessibilityLabel={`Open ${task.title}`}
                >
                  <Txt variant="callout" numberOfLines={1}>{task.title}</Txt>
                  <Row gap={theme.spacing.s}>
                    {task.project ? (
                      <Txt variant="caption" tone="tertiary">{task.project.name}</Txt>
                    ) : null}
                    {task.dueDate ? (
                      <Txt variant="caption" tone="tertiary">{Format.relativeDay(task.dueDate)}</Txt>
                    ) : null}
                  </Row>
                </Pressable>
                <SignalBadge band={task.signalBand} />
                <Button
                  label="Add"
                  onPress={() => toggle(task.id)}
                  token="blue"
                  disabled={selected.length >= 3}
                />
              </Row>
            ))}
        </Card>

        <Button label="Done" onPress={() => void save()} prominent />

        <View style={{ gap: theme.spacing.s }}>
          <Button
            label="Set today aside"
            token="mint"
            onPress={async () => {
              if (!db) return;
              await markRestDay(db, new Date());
              lightHaptic();
              refresh();
              router.back();
            }}
          />
          <Txt variant="caption" tone="tertiary" style={{ textAlign: 'center' }}>
            Rest days keep your streak. They&apos;re a choice, not a gap.
          </Txt>
        </View>
      </Screen>
    </>
  );
}

async function loadDaily(
  db: SqlDatabase,
  startHour: number,
  endHour: number,
): Promise<Data> {
  const now = new Date();
  const views = await loadTaskViews(db, await allTasks(db));
  const candidates = views
    .filter((task) => taskStatusIsOpen(task.status) && !task.isSomeday && !task.isBlocked)
    .sort((a, b) => b.signalScore - a.signalScore);

  const plan = await dailyPlanFor(db, now);
  const entries = plan ? await dailyPlanEntries(db, plan.id) : [];

  return {
    candidates,
    chosenIds: entries
      .filter((entry) => entry.slot === 'bigThree' && entry.taskId != null)
      .map((entry) => entry.taskId as string),
    intention: plan?.intention ?? '',
    capacity: await dayCapacity(db, now, [], [], { startHour, endHour }),
  };
}
