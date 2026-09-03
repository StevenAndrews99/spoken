import React from 'react';
import { Pressable, View } from 'react-native';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { Card, EmptyState, ProgressBar, Row, Screen, SectionHeader, Txt } from '@/ui/primitives';
import { MomentumBadge, ProgressRing } from '@/ui/signal';
import { TaskRow, completionHaptic } from '@/ui/task';
import { ItemControls } from '@/ui/ItemControls';
import { ItemList, ItemTypeChip } from '@/ui/item';
import { useApp, useQuery, useTheme } from '@/state/AppProvider';
import { asToken } from '@/design/theme';
import * as Format from '@/design/format';
import type { SqlDatabase } from '@/db/adapter';
import { activityForProject } from '@/db/repositories/activity';
import {
  getProject, kpisFor, measurementsFor, milestonesFor,
} from '@/db/repositories/catalog';
import { allPurchases, allRecurringCosts, toCost, toLine } from '@/db/repositories/purchases';
import { loadTaskViews, tasksForProject } from '@/db/repositories/tasks';
import {
  taskStatusIsOpen, type ActivityRecord, type Kpi, type Milestone, type Project, type TaskView,
} from '@/db/models';
import { completeTask } from '@/services/taskService';
import { EMPTY_SUMMARY, summarise, totalPotential, type FinancialSummary } from '@/domain/purchasing/financials';
import { momentumSummary } from '@/domain/momentum/momentum';
import { addDays } from '@/domain/core/dates';
import { projectStatusToItem } from '@/domain/items/item';
import { itemRoute, itemsForParent, type ItemRef } from '@/services/itemService';

interface Data {
  project: Project | null;
  tasks: TaskView[];
  milestones: Milestone[];
  kpis: { kpi: Kpi; current: number; progress: number }[];
  finance: FinancialSummary;
  activity: ActivityRecord[];
  /** Everything else filed under this project: goals, purchases and ideas. */
  children: ItemRef[];
}

const EMPTY: Data = {
  project: null, tasks: [], milestones: [], kpis: [],
  finance: EMPTY_SUMMARY, activity: [], children: [],
};

/**
 * The project dashboard.
 *
 * Built to answer, in order: what are we trying to do, what happens next, how
 * far along are we, what is stuck, and what will it cost. Sections appear only
 * when they have something in them, so a young project stays readable.
 */
export default function ProjectScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const theme = useTheme();
  const { db, refresh } = useApp();

  const { data, reload } = useQuery<Data>((database) => loadProject(database, id), EMPTY, [id]);

  const project = data.project;
  if (!project) {
    return (
      <>
        <Stack.Screen options={{ title: '' }} />
        <Screen><Txt variant="callout" tone="secondary">This project no longer exists.</Txt></Screen>
      </>
    );
  }

  const token = asToken(project.colorToken);
  const counted = data.tasks.filter((task) => task.status !== 'archived');
  const done = counted.filter((task) => task.status === 'completed').length;
  const progress = counted.length === 0 ? 0 : done / counted.length;
  const open = data.tasks
    .filter((task) => taskStatusIsOpen(task.status))
    .sort((a, b) => b.signalScore - a.signalScore);

  const ref: ItemRef = {
    id: project.id,
    type: 'project',
    title: project.name,
    detail: project.detail,
    status: projectStatusToItem(project.status),
    colorToken: project.colorToken,
    parentId: null,
    createdAt: project.createdAt,
  };

  // Open tasks get the richer row below - checkbox, signal, due date - but
  // only the first few, so the section stays a shortlist rather than a dump.
  const nextUp = open.slice(0, 8);

  // Everything else under the project, whatever it is. Derived by subtracting
  // what is already on screen rather than by filtering on type, so nothing can
  // be filed here and rendered nowhere: a task set to Done used to vanish from
  // its own project.
  const shownIds = new Set(nextUp.map((task) => task.id));
  const others = data.children.filter(
    (child) => !(child.type === 'task' && shownIds.has(child.id)),
  );

  return (
    <>
      <Stack.Screen options={{ title: project.name }} />
      <Screen>
        <Card>
          <Txt variant="title">{project.name}</Txt>
          {project.detail ? <Txt variant="body" tone="secondary">{project.detail}</Txt> : null}
          <Row gap={theme.spacing.m}>
            <View style={{ flex: 1 }}><ProgressBar progress={progress} token={token} /></View>
            <Txt variant="caption" tone="secondary">{Format.percent(progress)}</Txt>
          </Row>
          {project.targetDate ? (
            <Txt variant="caption" tone="secondary">Target {Format.relativeDay(project.targetDate)}</Txt>
          ) : null}
        </Card>

        <View style={{ gap: theme.spacing.m }}>
          <SectionHeader title="Details" />
          <Card>
            <Row gap={theme.spacing.s}>
              <Txt variant="caption" tone="tertiary" style={{ flex: 1, fontWeight: '600' }}>
                ITEM TYPE
              </Txt>
              <ItemTypeChip type="project" />
            </Row>
            <ItemControls item={ref} onChanged={reload} />
          </Card>
        </View>

        <Card>
          <Row gap={theme.spacing.l}>
            <ProgressRing
              progress={project.momentumScore / 100}
              size={60}
              token={token}
              label={String(Math.round(project.momentumScore))}
            />
            <View style={{ flex: 1, gap: theme.spacing.xs }}>
              <MomentumBadge state={project.momentumState} />
              <Txt variant="caption" tone="secondary">{momentumSummary(project.momentumState)}</Txt>
            </View>
          </Row>
        </Card>

        {data.kpis.length > 0 ? (
          <View style={{ gap: theme.spacing.m }}>
            <SectionHeader title="Numbers" />
            {data.kpis.map(({ kpi, current, progress: kpiProgress }) => (
              <Card key={kpi.id}>
                <Row>
                  <Txt variant="headline" style={{ flex: 1 }}>{kpi.name}</Txt>
                </Row>
                <Row gap={theme.spacing.xs} align="flex-end">
                  <Txt variant="metric">{Format.metric(current)}</Txt>
                  <Txt variant="caption" tone="secondary">
                    of {Format.metric(kpi.targetValue, kpi.unit)}
                  </Txt>
                </Row>
                <ProgressBar progress={kpiProgress} token={kpiProgress >= 1 ? 'sage' : 'blue'} />
              </Card>
            ))}
          </View>
        ) : null}

        <View style={{ gap: theme.spacing.m }}>
          <SectionHeader title="Next up" subtitle={open.length === 0 ? null : `${open.length} open`} />
          {open.length === 0 ? (
            <Card>
              <EmptyState
                title="No tasks yet"
                message="What's the next action that would move this forward?"
                actionLabel="Capture Something"
                onAction={() => router.push('/capture')}
              />
            </Card>
          ) : (
            <Card padding={theme.spacing.m}>
              {nextUp.map((task) => (
                <TaskRow
                  key={task.id}
                  task={task}
                  showProject={false}
                  onPress={() => router.push(`/task/${task.id}`)}
                  onToggle={async () => {
                    if (!db) return;
                    await completeTask(db, task.id);
                    completionHaptic(task.signalBand);
                    refresh();
                    reload();
                  }}
                />
              ))}
            </Card>
          )}
        </View>

        {others.length > 0 ? (
          <View style={{ gap: theme.spacing.m }}>
            <SectionHeader
              title="Everything else here"
              subtitle={`${others.length} ${others.length === 1 ? 'item' : 'items'}`}
            />
            <Card padding={theme.spacing.m}>
              <ItemList items={others} onOpen={(child) => router.push(itemRoute(child))} />
            </Card>
          </View>
        ) : null}

        {data.milestones.length > 0 ? (
          <View style={{ gap: theme.spacing.m }}>
            <SectionHeader title="Milestones" />
            <Card padding={theme.spacing.m}>
              {data.milestones.map((milestone) => (
                <Row key={milestone.id}>
                  <Txt
                    variant="callout"
                    style={{ flex: 1 }}
                    tone={milestone.completedAt ? 'tertiary' : 'primary'}
                  >
                    {milestone.completedAt ? '✓ ' : '○ '}{milestone.title}
                  </Txt>
                  {milestone.targetDate ? (
                    <Txt variant="caption" tone="secondary">
                      {Format.relativeDay(milestone.targetDate)}
                    </Txt>
                  ) : null}
                </Row>
              ))}
            </Card>
          </View>
        ) : null}

        {totalPotential(data.finance) > 0 ? (
          <View style={{ gap: theme.spacing.m }}>
            <SectionHeader
              title="What this costs"
              subtitle="If you buy everything currently on the list"
            />
            <Card>
              <Txt variant="metric">{Format.moneyRounded(totalPotential(data.finance))}</Txt>
              <Row gap={theme.spacing.l}>
                <View>
                  <Txt variant="headline">{Format.moneyRounded(data.finance.committed)}</Txt>
                  <Txt variant="caption" tone="tertiary">committed</Txt>
                </View>
                <View>
                  <Txt variant="headline">{Format.moneyRounded(data.finance.planned)}</Txt>
                  <Txt variant="caption" tone="tertiary">planned</Txt>
                </View>
                <View>
                  <Txt variant="headline">{Format.moneyRounded(data.finance.considering)}</Txt>
                  <Txt variant="caption" tone="tertiary">considering</Txt>
                </View>
              </Row>
              {data.finance.monthlyRecurring > 0 ? (
                <Txt variant="caption" tone="secondary">
                  Plus {Format.money(data.finance.monthlyRecurring)} a month in subscriptions
                </Txt>
              ) : null}
            </Card>
          </View>
        ) : null}

        {data.activity.length > 0 ? (
          <View style={{ gap: theme.spacing.m }}>
            <SectionHeader title="Recently" />
            <Card padding={theme.spacing.m}>
              {data.activity.slice(0, 8).map((record) => (
                <Row key={record.id}>
                  <Txt variant="caption" style={{ flex: 1 }} numberOfLines={1}>{record.title}</Txt>
                  <Txt variant="caption" tone="tertiary">{Format.relativeDay(record.occurredAt)}</Txt>
                </Row>
              ))}
            </Card>
          </View>
        ) : null}
      </Screen>
    </>
  );
}

async function loadProject(db: SqlDatabase, id: string): Promise<Data> {
  const project = await getProject(db, id);
  if (!project) return EMPTY;

  const tasks = await tasksForProject(db, id);
  const kpis = await kpisFor(db, { projectId: id });

  const kpiData = await Promise.all(
    kpis.map(async (kpi) => {
      const measurements = await measurementsFor(db, kpi.id);
      const current = measurements.at(-1)?.value ?? kpi.startValue;
      // Progress is measured from the starting point rather than from zero:
      // moving bugs from 40 to 20 against a target of 0 is halfway, not nowhere.
      const span = kpi.targetValue - kpi.startValue;
      const progress = span === 0 ? 0 : Math.min(1, Math.max(0, (current - kpi.startValue) / span));
      return { kpi, current, progress };
    }),
  );

  const purchases = (await allPurchases(db)).filter((purchase) => purchase.projectId === id);
  const costs = (await allRecurringCosts(db)).filter((cost) => cost.projectId === id);

  return {
    project,
    tasks: await loadTaskViews(db, tasks),
    milestones: await milestonesFor(db, { projectId: id }),
    kpis: kpiData,
    finance: summarise(purchases.map(toLine), costs.map(toCost)),
    activity: await activityForProject(db, id, addDays(new Date(), -30)),
    children: await itemsForParent(db, id),
  };
}
