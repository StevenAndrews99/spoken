import React, { useState } from 'react';
import { TextInput, View } from 'react-native';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { Button, Card, Divider, Row, Screen, SectionHeader, Txt } from '@/ui/primitives';
import { SignalBadge } from '@/ui/signal';
import { Checkbox, completionHaptic, lightHaptic } from '@/ui/task';
import { ItemControls } from '@/ui/ItemControls';
import { ItemTypeChip } from '@/ui/item';
import { useApp, useQuery, useTheme } from '@/state/AppProvider';
import { asToken } from '@/design/theme';
import * as Format from '@/design/format';
import type { SqlDatabase } from '@/db/adapter';
import {
  addSubtask, getTask, loadTaskViews, setSubtaskComplete, subtasksFor,
} from '@/db/repositories/tasks';
import type { Subtask, TaskView } from '@/db/models';
import {
  completeTask, moveToSomeday, postponeTask, removeTask, reopenTask, setManualBand,
} from '@/services/taskService';
import { buildSignalInput, loadWeights } from '@/services/signalService';
import { SignalEngine } from '@/domain/signal/engine';
import { SignalBand, bandTitle } from '@/domain/signal/band';
import { explainScore, type SignalScore } from '@/domain/signal/score';
import { factorTitle } from '@/domain/signal/weights';
import { addDays } from '@/domain/core/dates';
import { taskStatusToItem } from '@/domain/items/item';
import type { ItemRef } from '@/services/itemService';

interface Data {
  task: TaskView | null;
  subtasks: Subtask[];
  blockers: TaskView[];
  score: SignalScore | null;
}

/**
 * One task, in full — including the engine's working.
 *
 * A score nobody can interrogate is a score nobody will trust, so every factor
 * and the points it contributed are on the page, with an override that always
 * wins.
 */
export default function TaskDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const theme = useTheme();
  const { db, refresh, celebrate } = useApp();
  const [newSubtask, setNewSubtask] = useState('');
  const [showWorking, setShowWorking] = useState(false);

  const { data, reload } = useQuery<Data>(
    (database) => loadTask(database, id), { task: null, subtasks: [], blockers: [], score: null }, [id],
  );

  const task = data.task;
  if (!task) {
    return (
      <>
        <Stack.Screen options={{ title: '' }} />
        <Screen><Txt variant="callout" tone="secondary">This task no longer exists.</Txt></Screen>
      </>
    );
  }

  const isComplete = task.status === 'completed';

  const ref: ItemRef = {
    id: task.id,
    type: 'task',
    title: task.title,
    detail: task.detail,
    status: taskStatusToItem(task.status),
    colorToken: task.project?.colorToken ?? 'blue',
    parentId: task.projectId,
    createdAt: task.createdAt,
  };

  async function toggle() {
    if (!db || !task) return;
    if (isComplete) {
      await reopenTask(db, task.id);
    } else {
      const outcome = await completeTask(db, task.id);
      completionHaptic(task.signalBand);
      if (outcome.milestoneReached) {
        celebrate({ title: 'Milestone reached', message: outcome.milestoneReached, experience: outcome.award.amount });
      } else if (outcome.award.didLevelUp) {
        celebrate({ title: `Level ${outcome.award.newLevel}`, message: "That's a good stretch of work.", experience: outcome.award.amount });
      }
    }
    refresh();
    reload();
  }

  return (
    <>
      <Stack.Screen options={{ title: '' }} />
      <Screen>
        <Card>
          <Row align="flex-start">
            <Txt variant="title" style={{ flex: 1 }}>{task.title}</Txt>
            <SignalBadge
              band={task.signalBand}
              score={task.signalScore}
              isOverridden={task.manualSignalBand != null}
              variant="full"
            />
          </Row>

          {task.detail ? <Txt variant="body" tone="secondary">{task.detail}</Txt> : null}

          <Row gap={theme.spacing.m} style={{ flexWrap: 'wrap' }}>
            {task.dueDate ? (
              <Txt variant="caption" tone="secondary">Due {Format.relativeDay(task.dueDate)}</Txt>
            ) : null}
            {task.estimatedDuration ? (
              <Txt variant="caption" tone="secondary">{Format.duration(task.estimatedDuration)}</Txt>
            ) : null}
            {task.postponementCount > 0 ? (
              <Txt variant="caption" tone="tertiary">pushed {task.postponementCount}×</Txt>
            ) : null}
          </Row>

          <Button
            label={isComplete ? 'Mark not done' : 'Mark done'}
            onPress={() => void toggle()}
            prominent={!isComplete}
            token={asToken(task.project?.colorToken)}
          />
        </Card>

        <View style={{ gap: theme.spacing.m }}>
          <SectionHeader title="Details" />
          <Card>
            <Row gap={theme.spacing.s}>
              <Txt variant="caption" tone="tertiary" style={{ flex: 1, fontWeight: '600' }}>
                ITEM TYPE
              </Txt>
              <ItemTypeChip type="task" />
            </Row>
            <ItemControls item={ref} onChanged={reload} />
          </Card>
        </View>

        {task.isBlocked ? (
          <Card>
            <Txt variant="headline">Waiting on other work</Txt>
            <Txt variant="caption" tone="secondary">This can&apos;t start until these are done.</Txt>
            {data.blockers.map((blocker) => (
              <Row key={blocker.id}>
                <Txt variant="callout" style={{ flex: 1 }}>{blocker.title}</Txt>
              </Row>
            ))}
          </Card>
        ) : null}

        {data.score ? (
          <View style={{ gap: theme.spacing.m }}>
            <SectionHeader
              title="Why this score"
              subtitle={explainScore(data.score)}
              actionLabel={showWorking ? 'Hide' : 'Show working'}
              onAction={() => setShowWorking((value) => !value)}
            />
            {showWorking ? (
              <Card>
                {[...data.score.contributions]
                  .sort((a, b) => b.contribution - a.contribution)
                  .map((contribution) => (
                    <Row key={contribution.factor}>
                      <Txt variant="callout" style={{ flex: 1 }}>{factorTitle(contribution.factor)}</Txt>
                      <Txt variant="caption" tone="tertiary">
                        +{contribution.contribution.toFixed(1)}
                      </Txt>
                    </Row>
                  ))}
                <Divider />
                <Txt variant="caption" tone="secondary">Set it yourself — your call always wins.</Txt>
                <Row gap={theme.spacing.s} style={{ flexWrap: 'wrap' }}>
                  {[null, SignalBand.critical, SignalBand.high, SignalBand.signal, SignalBand.low, SignalBand.noise].map(
                    (band) => (
                      <Button
                        key={band ?? 'auto'}
                        label={band == null ? 'Automatic' : bandTitle(band)}
                        token={task.manualSignalBand === band ? 'blue' : 'slate'}
                        prominent={task.manualSignalBand === band}
                        onPress={async () => {
                          if (!db) return;
                          await setManualBand(db, task.id, band);
                          lightHaptic();
                          refresh();
                          reload();
                        }}
                      />
                    ),
                  )}
                </Row>
              </Card>
            ) : null}
          </View>
        ) : null}

        <View style={{ gap: theme.spacing.m }}>
          <SectionHeader
            title="Steps"
            subtitle={
              data.subtasks.length === 0
                ? null
                : `${data.subtasks.filter((s) => s.isComplete).length} of ${data.subtasks.length}`
            }
          />
          <Card padding={theme.spacing.m}>
            {data.subtasks.map((subtask) => (
              <Row key={subtask.id}>
                <Checkbox
                  checked={subtask.isComplete}
                  onPress={async () => {
                    if (!db) return;
                    await setSubtaskComplete(db, subtask.id, !subtask.isComplete);
                    lightHaptic();
                    reload();
                  }}
                />
                <Txt
                  variant="callout"
                  tone={subtask.isComplete ? 'tertiary' : 'primary'}
                  style={[{ flex: 1 }, subtask.isComplete ? { textDecorationLine: 'line-through' } : null]}
                >
                  {subtask.title}
                </Txt>
              </Row>
            ))}
            <TextInput
              value={newSubtask}
              onChangeText={setNewSubtask}
              placeholder="Add a step"
              placeholderTextColor={theme.color.textTertiary}
              onSubmitEditing={async () => {
                const trimmed = newSubtask.trim();
                if (!db || trimmed === '') return;
                await addSubtask(db, task.id, trimmed);
                setNewSubtask('');
                lightHaptic();
                reload();
              }}
              style={{
                color: theme.color.textPrimary,
                fontSize: theme.font.callout,
                paddingVertical: theme.spacing.m,
              }}
            />
          </Card>
        </View>

        {task.project || task.goal ? (
          <View style={{ gap: theme.spacing.m }}>
            <SectionHeader title="What this connects to" />
            <Card>
              {task.project ? (
                <Row>
                  <Txt variant="callout" style={{ flex: 1 }}>{task.project.name}</Txt>
                  <Txt variant="caption" tone="tertiary">Project</Txt>
                </Row>
              ) : null}
              {task.goal ? (
                <>
                  <Row>
                    <Txt variant="callout" style={{ flex: 1 }}>{task.goal.title}</Txt>
                    <Txt variant="caption" tone="tertiary">Goal</Txt>
                  </Row>
                  {task.goal.motivation ? (
                    <Txt variant="caption" tone="secondary">“{task.goal.motivation}”</Txt>
                  ) : null}
                </>
              ) : null}
            </Card>
          </View>
        ) : null}

        {!isComplete ? (
          <View style={{ gap: theme.spacing.s }}>
            <Button
              label="Push to tomorrow"
              token="slate"
              onPress={async () => {
                if (!db) return;
                await postponeTask(db, task.id, addDays(new Date(), 1));
                lightHaptic();
                refresh();
                reload();
              }}
            />
            {!task.isSomeday ? (
              <Button
                label="Move to Someday"
                token="lavender"
                onPress={async () => {
                  if (!db) return;
                  await moveToSomeday(db, task.id);
                  lightHaptic();
                  refresh();
                  router.back();
                }}
              />
            ) : null}
            <Button
              label="Delete"
              token="peach"
              onPress={async () => {
                if (!db) return;
                await removeTask(db, task.id);
                refresh();
                router.back();
              }}
            />
          </View>
        ) : null}
      </Screen>
    </>
  );
}

async function loadTask(db: SqlDatabase, id: string): Promise<Data> {
  const task = await getTask(db, id);
  if (!task) return { task: null, subtasks: [], blockers: [], score: null };

  const views = await loadTaskViews(db, [task]);
  const view = views[0];

  const blockerRows = view.blockedByIds.length > 0
    ? await Promise.all(view.blockedByIds.map((blockerId) => getTask(db, blockerId)))
    : [];
  const blockerTasks = blockerRows.filter((row): row is NonNullable<typeof row> => row != null);
  const blockers = blockerTasks.length > 0 ? await loadTaskViews(db, blockerTasks) : [];

  const weights = await loadWeights(db);
  const engine = new SignalEngine(weights);
  const score = engine.score(buildSignalInput(view, new Set()), new Date());

  return {
    task: view,
    subtasks: await subtasksFor(db, id),
    blockers: blockers.filter((blocker) => blocker.status !== 'completed'),
    score,
  };
}
