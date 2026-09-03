import React from 'react';
import { Pressable, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Button, Card, EmptyState, MascotMessage, Row, Screen, SectionHeader, StatTile, Txt } from '@/ui/primitives';
import { MomentumBadge, SignalBadge, WheelChart } from '@/ui/signal';
import { Checkbox, completionHaptic, lightHaptic } from '@/ui/task';
import { ItemList } from '@/ui/item';
import { useApp, useQuery, useTheme } from '@/state/AppProvider';
import { asToken } from '@/design/theme';
import * as Format from '@/design/format';
import type { SqlDatabase } from '@/db/adapter';
import { allProjects } from '@/db/repositories/catalog';
import { unprocessedCaptures } from '@/db/repositories/planning';
import { allTasks, loadTaskViews } from '@/db/repositories/tasks';
import { projectStatusIsOpen, taskStatusIsOpen, type Project, type TaskView } from '@/db/models';
import { lowSignalWork, selectTodaysSignal } from '@/services/signalService';
import { completeTask, postponeTask, reopenTask } from '@/services/taskService';
import { dayCapacity } from '@/services/planningService';
import { itemRoute, todaysAgenda, type ItemRef } from '@/services/itemService';
import { personalWheelIn, spokeColors } from '@/services/progressService';
import { EMPTY_WHEEL, mostNeglectedSpoke, wheelAlignmentScore, wheelHasData, type PersonalWheel } from '@/domain/analytics/personalWheel';
import { capacitySummary, isOvercommitted, type CapacityReport } from '@/domain/planning/capacity';
import { SignalBand } from '@/domain/signal/band';
import { todayRange, weekContaining } from '@/domain/core/dates';
import { isOverCapacity } from '@/domain/signal/todaysSignal';

interface TodayData {
  picks: TaskView[];
  agenda: ItemRef[];
  overdue: TaskView[];
  projects: Project[];
  wheel: PersonalWheel;
  colors: Record<string, string>;
  inboxCount: number;
  lowSignalCount: number;
  capacity: CapacityReport | null;
  plannedSeconds: number;
  overCapacity: boolean;
}

const EMPTY: TodayData = {
  picks: [], agenda: [], overdue: [], projects: [], wheel: EMPTY_WHEEL, colors: {},
  inboxCount: 0, lowSignalCount: 0, capacity: null, plannedSeconds: 0, overCapacity: false,
};

/**
 * The home screen. Answers one question: what deserves my attention today?
 *
 * Everything below the fold is progressive disclosure. It opens on three to
 * five things and a sense of the day's shape, not on a wall of widgets.
 */
export default function TodayScreen() {
  const router = useRouter();
  const theme = useTheme();
  const { profile, refresh, celebrate } = useApp();

  const { data } = useQuery<TodayData>(
    async (db) => loadToday(db, profile?.workingDayStartHour ?? 9, profile?.workingDayEndHour ?? 18, profile?.weekStartsOn ?? 1),
    EMPTY,
    [profile?.workingDayStartHour, profile?.workingDayEndHour],
  );


  const { db } = useApp();

  async function toggle(task: TaskView) {
    if (!db) return;
    if (task.status === 'completed') {
      await reopenTask(db, task.id);
    } else {
      const outcome = await completeTask(db, task.id);
      completionHaptic(task.signalBand);
      const celebration = celebrationFor(outcome, task.title);
      if (celebration) celebrate(celebration);
    }
    refresh();
  }

  async function pushToTomorrow(task: TaskView) {
    if (!db) return;
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    await postponeTask(db, task.id, tomorrow);
    lightHaptic();
    refresh();
  }

  const done = data.picks.filter((task) => task.status === 'completed').length;
  const message = mascotMessage(data, profile?.displayName ?? '');

  return (
    <Screen>
      <View style={{ gap: theme.spacing.s }}>
        <Txt variant="largeTitle">{greeting()}</Txt>
        <Txt variant="callout" tone="secondary">{Format.longDate(new Date())}</Txt>
        {message ? <MascotMessage message={message} token={data.overCapacity ? 'peach' : 'blue'} /> : null}
      </View>

      <View style={{ gap: theme.spacing.m }}>
        <SectionHeader
          title="Today's Signal"
          subtitle={
            data.picks.length === 0
              ? null
              : done > 0
                ? `${done} of ${data.picks.length} done · about ${Format.duration(data.plannedSeconds)}`
                : `${data.picks.length} things · about ${Format.duration(data.plannedSeconds)}`
          }
        />

        {data.picks.length === 0 ? (
          <Card>
            <EmptyState
              title="Nothing pressing"
              message="No high-signal work is waiting. That's a fine place to be — or add something you've been meaning to move forward."
              actionLabel="Capture Something"
              onAction={() => router.push('/capture')}
            />
          </Card>
        ) : (
          data.picks.map((task) => (
            <SignalTaskCard
              key={task.id}
              task={task}
              onToggle={() => void toggle(task)}
              onPush={() => void pushToTomorrow(task)}
              onOpen={() => router.push(`/task/${task.id}`)}
            />
          ))
        )}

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
      </View>

      {data.agenda.length > 0 ? (
        <View style={{ gap: theme.spacing.m }}>
          <SectionHeader
            title="Today's agenda"
            subtitle="What you've started, and what you added today"
          />
          <Card padding={theme.spacing.m}>
            <ItemList items={data.agenda} onOpen={(item) => router.push(itemRoute(item))} />
          </Card>
        </View>
      ) : null}

      {data.overdue.length > 0 ? (
        <View style={{ gap: theme.spacing.m }}>
          <SectionHeader title="Past their date" subtitle={`${data.overdue.length} waiting on a decision`} />
          <Card padding={theme.spacing.m}>
            {data.overdue.slice(0, 4).map((task) => (
              <Row key={task.id} gap={theme.spacing.s} align="flex-start">
                <Checkbox checked={false} onPress={() => void toggle(task)} />
                <Pressable style={{ flex: 1 }} onPress={() => router.push(`/task/${task.id}`)}>
                  <Txt variant="body" numberOfLines={1}>{task.title}</Txt>
                  <Txt variant="caption" color={theme.palette.peach}>
                    {task.dueDate ? Format.relativeDay(task.dueDate) : ''}
                  </Txt>
                </Pressable>
              </Row>
            ))}
          </Card>
        </View>
      ) : null}

      {data.inboxCount > 0 || data.lowSignalCount > 0 ? (
        <Row gap={theme.spacing.m}>
          {data.inboxCount > 0 ? (
            <Pressable style={{ flex: 1 }} onPress={() => router.push('/inbox')}>
              <StatTile value={String(data.inboxCount)} label="in your inbox" token="lavender" />
            </Pressable>
          ) : null}
          {data.lowSignalCount > 0 ? (
            <Pressable style={{ flex: 1 }} onPress={() => router.push('/noise')}>
              <StatTile value={String(data.lowSignalCount)} label="quieter items" token="slate" />
            </Pressable>
          ) : null}
        </Row>
      ) : null}

      {data.projects.length > 0 ? (
        <View style={{ gap: theme.spacing.m }}>
          <SectionHeader title="Projects" />
          {data.projects.slice(0, 4).map((project) => (
            <Pressable key={project.id} onPress={() => router.push(`/project/${project.id}`)}>
              <Card padding={theme.spacing.m}>
                <Row gap={theme.spacing.s}>
                  <Txt variant="headline" style={{ flex: 1 }} numberOfLines={1}>{project.name}</Txt>
                  <MomentumBadge state={project.momentumState} showLabel={false} />
                </Row>
              </Card>
            </Pressable>
          ))}
        </View>
      ) : null}

      <View style={{ gap: theme.spacing.m }}>
        <SectionHeader
          title="Your week so far"
          actionLabel="Details"
          onAction={() => router.push('/progress')}
        />
        <Card>
          <Row gap={theme.spacing.l} align="center">
            <WheelChart wheel={data.wheel} size={110} colors={data.colors} />
            <View style={{ flex: 1, gap: theme.spacing.xs }}>
              {wheelHasData(data.wheel) ? (
                <>
                  <Txt variant="metric">{Math.round(wheelAlignmentScore(data.wheel))}%</Txt>
                  <Txt variant="caption" tone="secondary">of your week matched what you intended</Txt>
                  {mostNeglectedSpoke(data.wheel) ? (
                    <Txt variant="caption" tone="tertiary">
                      {mostNeglectedSpoke(data.wheel)?.name} has had the least
                    </Txt>
                  ) : null}
                </>
              ) : (
                <Txt variant="caption" tone="secondary">Nothing tracked yet this week.</Txt>
              )}
            </View>
          </Row>
        </Card>
      </View>

      <Button label="Capture Something" onPress={() => router.push('/capture')} prominent />
    </Screen>
  );
}

function SignalTaskCard({
  task,
  onToggle,
  onPush,
  onOpen,
}: {
  task: TaskView;
  onToggle: () => void;
  onPush: () => void;
  onOpen: () => void;
}) {
  const theme = useTheme();
  const isComplete = task.status === 'completed';

  return (
    <Card>
      <Row align="flex-start" gap={theme.spacing.s}>
        <Checkbox checked={isComplete} onPress={onToggle} token={task.project?.colorToken} />
        <Pressable style={{ flex: 1, gap: theme.spacing.xs }} onPress={onOpen}>
          <Txt
            variant="headline"
            tone={isComplete ? 'tertiary' : 'primary'}
            style={isComplete ? { textDecorationLine: 'line-through' } : undefined}
          >
            {task.title}
          </Txt>
          {task.goal ? (
            <Txt variant="caption" tone="secondary" numberOfLines={1}>◎ {task.goal.title}</Txt>
          ) : null}
        </Pressable>
        <SignalBadge band={task.signalBand} score={task.signalScore} isOverridden={task.manualSignalBand != null} />
      </Row>

      <Row gap={theme.spacing.s} style={{ flexWrap: 'wrap' }}>
        {task.project ? (
          <Txt variant="caption" color={theme.palette[asToken(task.project.colorToken)]}>
            {task.project.name}
          </Txt>
        ) : null}
        {task.estimatedDuration ? (
          <Txt variant="caption" tone="tertiary">{Format.duration(task.estimatedDuration)}</Txt>
        ) : null}
        {task.dueDate ? (
          <Txt variant="caption" tone="tertiary">{Format.relativeDay(task.dueDate)}</Txt>
        ) : null}
      </Row>

      {!isComplete ? (
        <Row gap={theme.spacing.s}>
          <Button label="Not today" onPress={onPush} token="slate" style={{ flex: 1 }} />
          <Button label="Open" onPress={onOpen} token="blue" style={{ flex: 1 }} />
        </Row>
      ) : null}
    </Card>
  );
}

async function loadToday(
  db: SqlDatabase,
  startHour: number,
  endHour: number,
  weekStartsOn: number,
): Promise<TodayData> {
  const now = new Date();
  const tasks = await allTasks(db);
  const views = await loadTaskViews(db, tasks);
  const byId = new Map(views.map((view) => [view.id, view]));

  const scheduledToday = views.filter(
    (view) =>
      taskStatusIsOpen(view.status) &&
      view.scheduledStart != null &&
      view.scheduledStart >= todayRange(now).start &&
      view.scheduledStart < todayRange(now).end,
  );

  const capacity = await dayCapacity(
    db,
    now,
    scheduledToday.map((view) => view.estimatedDuration ?? 30 * 60),
    [],
    { startHour, endHour },
  );

  const selection = selectTodaysSignal(tasks, { availableDuration: capacity.availableDuration, now });
  const picks = selection.picks
    .map((candidate) => byId.get(candidate.id))
    .filter((view): view is TaskView => view != null);

  const overdue = views
    .filter((view) => taskStatusIsOpen(view.status) && view.dueDate != null && view.dueDate < now)
    .sort((a, b) => (a.dueDate?.getTime() ?? 0) - (b.dueDate?.getTime() ?? 0));

  const projects = (await allProjects(db))
    .filter((project) => projectStatusIsOpen(project.status))
    .sort((a, b) => b.momentumScore - a.momentumScore);

  const week = weekContaining(now, weekStartsOn);

  return {
    picks,
    // Deduped against the picks above, so nothing is listed twice on one screen.
    agenda: await todaysAgenda(db, { now, excludeIds: picks.map((pick) => pick.id) }),
    overdue,
    projects,
    wheel: await personalWheelIn(db, week),
    colors: await spokeColors(db),
    inboxCount: (await unprocessedCaptures(db)).length,
    lowSignalCount: lowSignalWork(tasks).length,
    capacity,
    plannedSeconds: selection.totalEstimatedDuration,
    overCapacity: isOverCapacity(selection),
  };
}

function greeting(): string {
  const hour = new Date().getHours();
  if (hour < 5) return 'Still up';
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

/**
 * One line, at most, and only when there is something worth saying.
 *
 * The mascot stays quiet on an ordinary day. A guide that comments on
 * everything stops being read.
 */
function mascotMessage(data: TodayData, _name: string): string | null {
  if (data.capacity && isOvercommitted(data.capacity)) return capacitySummary(data.capacity);
  if (data.overdue.length >= 3) return 'A few things have slipped past their date. Worth a quick pass.';
  if (data.picks.length === 0) {
    // "Nothing pressing" is only true when the agenda is empty too. Saying it
    // over a list of things the user just made would read as not paying
    // attention.
    if (data.agenda.length > 0) return null;
    return data.inboxCount > 0
      ? `Nothing planned yet. There are ${data.inboxCount} things waiting in your inbox.`
      : "Nothing pressing today. That's allowed.";
  }
  const strong = data.picks.filter((task) => task.signalBand >= SignalBand.high).length;
  if (strong >= 3) return `${strong} strong signals today.`;
  return null;
}

function celebrationFor(
  outcome: { award: { didLevelUp: boolean; newLevel: number; unlocked: string[]; amount: number }; milestoneReached: string | null; band: number },
  title: string,
) {
  if (outcome.milestoneReached) {
    return { title: 'Milestone reached', message: outcome.milestoneReached, experience: outcome.award.amount };
  }
  if (outcome.award.didLevelUp) {
    return { title: `Level ${outcome.award.newLevel}`, message: "That's a good stretch of work.", experience: outcome.award.amount };
  }
  if (outcome.award.unlocked.length > 0) {
    return { title: outcome.award.unlocked[0], message: 'Nice run.', experience: outcome.award.amount };
  }
  // Ordinary completions get a haptic, not a popup.
  if (outcome.band >= SignalBand.critical) {
    return { title: "That's a big one", message: title, experience: outcome.award.amount };
  }
  return null;
}

export { projectStatusIsOpen };
