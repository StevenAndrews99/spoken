import React, { useState } from 'react';
import { Pressable, TextInput, View } from 'react-native';
import { Stack, useRouter } from 'expo-router';
import { Button, Card, Row, Screen, SectionHeader, StatTile, Txt } from '@/ui/primitives';
import { MomentumBadge } from '@/ui/signal';
import { useApp, useQuery, useTheme } from '@/state/AppProvider';
import * as Format from '@/design/format';
import type { SqlDatabase } from '@/db/adapter';
import { allGoals, allProjects } from '@/db/repositories/catalog';
import { allTasks } from '@/db/repositories/tasks';
import { replaceWeeklyPlanEntries, weeklyPlanFor, weeklyPlanEntries } from '@/db/repositories/planning';
import type { Goal, Project, Task, WeeklyReviewSnapshot } from '@/db/models';
import { taskStatusIsOpen } from '@/db/models';
import { buildSnapshot, completeWeeklyPlanning, weekCapacity } from '@/services/planningService';
import { capacitySummary, isOvercommitted, type CapacityReport } from '@/domain/planning/capacity';
import { SignalBand } from '@/domain/signal/band';
import { previousWeek, startOfWeek, weekContaining, rangeContains } from '@/domain/core/dates';

interface Data {
  projects: Project[];
  goals: Goal[];
  dueThisWeek: Task[];
  lastWeek: WeeklyReviewSnapshot | null;
  capacity: CapacityReport | null;
  intention: string;
  outcomes: string[];
  focusIds: string[];
}

const EMPTY: Data = {
  projects: [], goals: [], dueThisWeek: [], lastWeek: null, capacity: null,
  intention: '', outcomes: ['', '', ''], focusIds: [],
};

/**
 * Guided weekly planning.
 *
 * One scrolling flow rather than a wizard — people abandon multi-screen
 * wizards, and every step here is skippable. What the app contributes is the
 * review material; the user only has to make choices.
 */
export default function WeeklyPlanScreen() {
  const router = useRouter();
  const theme = useTheme();
  const { db, profile, refresh, celebrate } = useApp();
  const weekStartsOn = profile?.weekStartsOn ?? 1;

  const [outcomes, setOutcomes] = useState<string[] | null>(null);
  const [intention, setIntention] = useState<string | null>(null);
  const [focus, setFocus] = useState<string[] | null>(null);

  const { data } = useQuery<Data>(
    (database) => loadWeekly(database, weekStartsOn, profile?.workingDayStartHour ?? 9, profile?.workingDayEndHour ?? 18),
    EMPTY,
    [weekStartsOn],
  );

  const currentOutcomes = outcomes ?? data.outcomes;
  const currentIntention = intention ?? data.intention;
  const currentFocus = focus ?? data.focusIds;

  async function save() {
    if (!db) return;
    const plan = await weeklyPlanFor(db, new Date(), weekStartsOn, true);
    if (plan) {
      await replaceWeeklyPlanEntries(db, plan.id, [
        ...currentOutcomes
          .map((title) => title.trim())
          .filter((title) => title !== '')
          .map((title) => ({ title, kind: 'outcome' as const })),
        ...currentFocus.map((projectId) => ({
          title: data.projects.find((project) => project.id === projectId)?.name ?? '',
          kind: 'projectFocus' as const,
          projectId,
        })),
      ]);
    }

    const award = await completeWeeklyPlanning(db, new Date(), currentIntention, weekStartsOn);
    celebrate({ title: 'Week planned', message: "That's the hard part done.", experience: award.amount });
    refresh();
    router.back();
  }

  return (
    <>
      <Stack.Screen options={{ title: 'This week' }} />
      <Screen>
        <Txt variant="title">{Format.weekLabel(startOfWeek(new Date(), weekStartsOn))}</Txt>

        {data.capacity ? (
          <Txt
            variant="callout"
            color={isOvercommitted(data.capacity) ? theme.palette.peach : theme.color.textSecondary}
          >
            {capacitySummary(data.capacity)}
          </Txt>
        ) : null}

        {data.lastWeek ? (
          <View style={{ gap: theme.spacing.m }}>
            <SectionHeader title="Last week" />
            <Row gap={theme.spacing.m}>
              <StatTile
                value={data.lastWeek.signalRatio == null ? '—' : Format.percent(data.lastWeek.signalRatio)}
                label="signal ratio"
                token="sage"
              />
              <StatTile value={String(data.lastWeek.tasksCompleted)} label="finished" token="blue" />
              <StatTile
                value={`${Math.round(data.lastWeek.focusMinutes / 60)}h`}
                label="focused"
                token="lavender"
              />
            </Row>
          </View>
        ) : null}

        <View style={{ gap: theme.spacing.m }}>
          <SectionHeader
            title="Top outcomes"
            subtitle="If only these happened, would the week have been worth it?"
          />
          <Card>
            {[0, 1, 2].map((index) => (
              <Row key={index}>
                <Txt variant="headline" tone="tertiary">{index + 1}</Txt>
                <TextInput
                  value={currentOutcomes[index] ?? ''}
                  onChangeText={(value) => {
                    const next = [...currentOutcomes];
                    next[index] = value;
                    setOutcomes(next);
                  }}
                  placeholder="Outcome"
                  placeholderTextColor={theme.color.textTertiary}
                  style={{
                    flex: 1,
                    color: theme.color.textPrimary,
                    fontSize: theme.font.body,
                    paddingVertical: theme.spacing.m,
                  }}
                />
              </Row>
            ))}
          </Card>
        </View>

        <View style={{ gap: theme.spacing.m }}>
          <SectionHeader title="Where the work goes" subtitle="Pick the projects that get real time" />
          <Card padding={theme.spacing.m}>
            {data.projects.map((project) => {
              const isPicked = currentFocus.includes(project.id);
              return (
                <Row key={project.id}>
                  <Pressable
                    style={{ flex: 1, paddingVertical: theme.spacing.s }}
                    onPress={() => router.push(`/project/${project.id}`)}
                    accessibilityRole="button"
                    accessibilityLabel={`Open ${project.name}`}
                  >
                    <Txt variant="callout">{project.name}</Txt>
                  </Pressable>
                  <MomentumBadge state={project.momentumState} showLabel={false} />
                  <Button
                    label={isPicked ? 'Picked' : 'Pick'}
                    token={isPicked ? 'blue' : 'slate'}
                    prominent={isPicked}
                    onPress={() =>
                      setFocus(
                        isPicked
                          ? currentFocus.filter((id) => id !== project.id)
                          : [...currentFocus, project.id],
                      )
                    }
                  />
                </Row>
              );
            })}
          </Card>
        </View>

        {/* Goals appear with their reason attached. It is the moment the "why"
            is most useful and the moment it is most often forgotten. */}
        {data.goals.length > 0 ? (
          <View style={{ gap: theme.spacing.m }}>
            <SectionHeader title="What it's all for" />
            {data.goals.slice(0, 3).map((goal) => (
              <Pressable key={goal.id} onPress={() => router.push(`/goal/${goal.id}`)}>
                <Card>
                  <Txt variant="headline">{goal.title}</Txt>
                  {goal.motivation ? (
                    <Txt variant="callout" tone="secondary">“{goal.motivation}”</Txt>
                  ) : null}
                </Card>
              </Pressable>
            ))}
          </View>
        ) : null}

        {data.dueThisWeek.length > 0 ? (
          <View style={{ gap: theme.spacing.m }}>
            <SectionHeader title="Due this week" />
            <Card padding={theme.spacing.m}>
              {data.dueThisWeek.slice(0, 6).map((task) => (
                <Pressable
                  key={task.id}
                  onPress={() => router.push(`/task/${task.id}`)}
                  accessibilityRole="button"
                  accessibilityLabel={`Open ${task.title}`}
                >
                  <Row style={{ paddingVertical: theme.spacing.s }}>
                    <Txt variant="callout" style={{ flex: 1 }} numberOfLines={1}>{task.title}</Txt>
                    {task.dueDate ? (
                      <Txt variant="caption" tone="secondary">{Format.relativeDay(task.dueDate)}</Txt>
                    ) : null}
                  </Row>
                </Pressable>
              ))}
            </Card>
          </View>
        ) : null}

        <View style={{ gap: theme.spacing.m }}>
          <SectionHeader title="An intention for the week" />
          <TextInput
            value={currentIntention}
            onChangeText={setIntention}
            placeholder="Optional"
            placeholderTextColor={theme.color.textTertiary}
            multiline
            style={{
              color: theme.color.textPrimary,
              fontSize: theme.font.body,
              padding: theme.spacing.m,
              backgroundColor: theme.color.surface,
              borderRadius: theme.radius.medium,
              minHeight: 70,
            }}
          />
        </View>

        <Button label="Done" onPress={() => void save()} prominent />
      </Screen>
    </>
  );
}

async function loadWeekly(
  db: SqlDatabase,
  weekStartsOn: number,
  startHour: number,
  endHour: number,
): Promise<Data> {
  const now = new Date();
  const week = weekContaining(now, weekStartsOn);
  const tasks = await allTasks(db);

  const plan = await weeklyPlanFor(db, now, weekStartsOn);
  const entries = plan ? await weeklyPlanEntries(db, plan.id) : [];

  return {
    projects: (await allProjects(db)).filter((project) => project.status === 'active'),
    goals: (await allGoals(db)).filter((goal) => goal.status === 'active'),
    dueThisWeek: tasks
      .filter((task) => taskStatusIsOpen(task.status) && task.dueDate != null && rangeContains(week, task.dueDate))
      .sort((a, b) => (a.dueDate?.getTime() ?? 0) - (b.dueDate?.getTime() ?? 0)),
    lastWeek: await buildSnapshot(db, previousWeek(now, weekStartsOn).start, weekStartsOn),
    capacity: await weekCapacity(
      db,
      now,
      tasks
        .filter((task) => taskStatusIsOpen(task.status) && task.signalBand >= SignalBand.signal)
        .map((task) => task.estimatedDuration ?? 30 * 60),
      [],
      { startHour, endHour },
      weekStartsOn,
    ),
    intention: plan?.intention ?? '',
    outcomes: [
      ...entries.filter((entry) => entry.kind === 'outcome').map((entry) => entry.title),
      '', '', '',
    ].slice(0, 3),
    focusIds: entries
      .filter((entry) => entry.kind === 'projectFocus' && entry.projectId != null)
      .map((entry) => entry.projectId as string),
  };
}
