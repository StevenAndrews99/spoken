import React, { useState } from 'react';
import { Pressable, TextInput, View } from 'react-native';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import {
  Button, Card, Divider, ProgressBar, Row, Screen, SectionHeader, Txt,
} from '@/ui/primitives';
import { MomentumBadge, ProgressRing } from '@/ui/signal';
import { Checkbox, completionHaptic, lightHaptic } from '@/ui/task';
import { ItemControls } from '@/ui/ItemControls';
import { ItemTypeChip } from '@/ui/item';
import { useApp, useQuery, useTheme } from '@/state/AppProvider';
import { asToken } from '@/design/theme';
import * as Format from '@/design/format';
import type { SqlDatabase } from '@/db/adapter';
import {
  allProjects, completeMilestone, createMilestone, getGoal, milestonesFor, updateGoal,
} from '@/db/repositories/catalog';
import { goalProgress, type Goal, type Milestone, type Project } from '@/db/models';
import { completeGoal, recordGoalProgress, reopenGoal } from '@/services/goalService';
import { SignalBand } from '@/domain/signal/band';
import { goalStatusToItem } from '@/domain/items/item';
import type { ItemRef } from '@/services/itemService';

interface Data {
  goal: Goal | null;
  projects: Project[];
  milestones: Milestone[];
}

const EMPTY: Data = { goal: null, projects: [], milestones: [] };

/** Coarse steps for goals nobody can put a number on. */
const STEPS = [0, 0.25, 0.5, 0.75, 1] as const;

/**
 * One goal, and everything you can do to it.
 *
 * Goals were previously read-only cards, which made the wheel and the weekly
 * review quietly dishonest — nothing could be moved, so nothing moved. The
 * point of this screen is that progress is always one tap away, whether the
 * goal has a number attached or only a feeling.
 */
export default function GoalDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const theme = useTheme();
  const { db, refresh, celebrate } = useApp();

  const [isEditing, setIsEditing] = useState(false);
  const [draftTitle, setDraftTitle] = useState<string | null>(null);
  const [draftMotivation, setDraftMotivation] = useState<string | null>(null);
  const [draftValue, setDraftValue] = useState<string | null>(null);
  const [newMilestone, setNewMilestone] = useState('');

  const { data, reload } = useQuery<Data>((database) => loadGoal(database, id), EMPTY, [id]);

  const goal = data.goal;
  if (!goal) {
    return (
      <>
        <Stack.Screen options={{ title: '' }} />
        <Screen><Txt variant="callout" tone="secondary">This goal no longer exists.</Txt></Screen>
      </>
    );
  }

  const token = asToken(goal.colorToken, 'lavender');
  const progress = goalProgress(goal);
  const isComplete = goal.status === 'completed';
  const hasTarget = goal.targetValue != null && goal.targetValue !== 0;

  const ref: ItemRef = {
    id: goal.id,
    type: 'goal',
    title: goal.title,
    detail: goal.detail,
    status: goalStatusToItem(goal.status),
    colorToken: goal.colorToken,
    parentId: goal.projectId,
    createdAt: goal.createdAt,
  };

  async function saveEdits() {
    if (!db || !goal) return;
    await updateGoal(db, goal.id, {
      title: (draftTitle ?? goal.title).trim() || goal.title,
      detail: goal.detail,
      motivation: draftMotivation ?? goal.motivation,
      kind: goal.kind,
      status: goal.status,
      priority: goal.priority,
      colorToken: goal.colorToken,
      targetDate: goal.targetDate,
      targetValue: goal.targetValue,
      currentValue: goal.currentValue,
      unit: goal.unit,
    });
    setIsEditing(false);
    setDraftTitle(null);
    setDraftMotivation(null);
    lightHaptic();
    refresh();
    reload();
  }

  async function setProgress(values: { currentValue?: number | null; manualProgress?: number | null }) {
    if (!db || !goal) return;
    await recordGoalProgress(db, goal, values);
    lightHaptic();
    refresh();
    reload();
  }

  async function toggleComplete() {
    if (!db || !goal) return;
    if (isComplete) {
      await reopenGoal(db, goal.id);
    } else {
      const earned = await completeGoal(db, goal);
      completionHaptic(SignalBand.critical);
      celebrate({
        title: 'Goal reached',
        message: goal.title,
        experience: earned.amount,
      });
    }
    refresh();
    reload();
  }


  async function addMilestone() {
    if (!db || !goal) return;
    const title = newMilestone.trim();
    if (title.length === 0) return;
    await createMilestone(db, { title, goalId: goal.id });
    setNewMilestone('');
    lightHaptic();
    reload();
  }

  return (
    <>
      <Stack.Screen options={{ title: '' }} />
      <Screen>
        <Card>
          <Row gap={theme.spacing.l} align="center">
            <ProgressRing
              progress={progress}
              size={64}
              token={token}
              label={Format.percent(progress)}
            />
            <View style={{ flex: 1, gap: theme.spacing.xs }}>
              {isEditing ? (
                <TextInput
                  value={draftTitle ?? goal.title}
                  onChangeText={setDraftTitle}
                  placeholder="What outcome are you after?"
                  placeholderTextColor={theme.color.textTertiary}
                  style={{
                    color: theme.color.textPrimary,
                    fontSize: theme.font.title,
                    fontWeight: '700',
                  }}
                />
              ) : (
                <Txt variant="title">{goal.title}</Txt>
              )}
              {goal.targetDate ? (
                <Txt variant="caption" tone="secondary">By {Format.relativeDay(goal.targetDate)}</Txt>
              ) : null}
            </View>
          </Row>

          {/* The "why" is the part that keeps a goal honest, so it is editable
              in place rather than buried in a settings sheet. */}
          {isEditing ? (
            <TextInput
              value={draftMotivation ?? goal.motivation}
              onChangeText={setDraftMotivation}
              placeholder="Why does this matter?"
              placeholderTextColor={theme.color.textTertiary}
              multiline
              style={{
                color: theme.color.textSecondary,
                fontSize: theme.font.callout,
                padding: theme.spacing.m,
                backgroundColor: theme.color.background,
                borderRadius: theme.radius.medium,
                minHeight: 60,
              }}
            />
          ) : goal.motivation ? (
            <Txt variant="callout" tone="secondary">“{goal.motivation}”</Txt>
          ) : null}

          <Row gap={theme.spacing.s} style={{ flexWrap: 'wrap' }}>
            {isEditing ? (
              <>
                <Button label="Save" onPress={() => void saveEdits()} token={token} prominent />
                <Button
                  label="Cancel"
                  token="slate"
                  onPress={() => {
                    setIsEditing(false);
                    setDraftTitle(null);
                    setDraftMotivation(null);
                  }}
                />
              </>
            ) : (
              <>
                <Button
                  label={isComplete ? 'Reopen' : 'Mark reached'}
                  onPress={() => void toggleComplete()}
                  token={token}
                  prominent={!isComplete}
                />
                <Button label="Edit" token="slate" onPress={() => setIsEditing(true)} />
              </>
            )}
          </Row>
        </Card>

        <View style={{ gap: theme.spacing.m }}>
          <SectionHeader title="Details" />
          <Card>
            <Row gap={theme.spacing.s}>
              <Txt variant="caption" tone="tertiary" style={{ flex: 1, fontWeight: '600' }}>
                ITEM TYPE
              </Txt>
              <ItemTypeChip type="goal" />
            </Row>
            <ItemControls item={ref} onChanged={reload} />
          </Card>
        </View>

        {!isComplete ? (
          <View style={{ gap: theme.spacing.m }}>
            <SectionHeader
              title="Where it stands"
              subtitle={hasTarget ? 'Update the number as it moves' : 'Roughly, how far along is it?'}
            />
            <Card>
              {hasTarget ? (
                <>
                  <Row gap={theme.spacing.s} align="flex-end">
                    <TextInput
                      value={draftValue ?? String(goal.currentValue ?? 0)}
                      onChangeText={setDraftValue}
                      keyboardType="decimal-pad"
                      style={{
                        color: theme.color.textPrimary,
                        fontSize: theme.font.metric,
                        fontWeight: '700',
                        minWidth: 80,
                      }}
                    />
                    <Txt variant="callout" tone="secondary" style={{ flex: 1, paddingBottom: 6 }}>
                      of {Format.metric(goal.targetValue ?? 0, goal.unit)}
                    </Txt>
                    <Button
                      label="Update"
                      token={token}
                      prominent
                      onPress={() => {
                        const parsed = Number(draftValue ?? '');
                        if (draftValue == null || !Number.isFinite(parsed)) return;
                        setDraftValue(null);
                        void setProgress({ currentValue: parsed });
                      }}
                    />
                  </Row>
                  <ProgressBar progress={progress} token={token} />
                </>
              ) : (
                <>
                  <ProgressBar progress={progress} token={token} />
                  <Row gap={theme.spacing.s} style={{ flexWrap: 'wrap' }}>
                    {STEPS.map((step) => (
                      <Button
                        key={step}
                        label={Format.percent(step)}
                        token={Math.abs(progress - step) < 0.01 ? token : 'slate'}
                        prominent={Math.abs(progress - step) < 0.01}
                        onPress={() => void setProgress({ manualProgress: step })}
                      />
                    ))}
                  </Row>
                  <Txt variant="caption" tone="tertiary">
                    An estimate is fine. It only has to be closer than nothing.
                  </Txt>
                </>
              )}
            </Card>
          </View>
        ) : null}

        <View style={{ gap: theme.spacing.m }}>
          <SectionHeader
            title="Milestones"
            subtitle={
              data.milestones.length === 0
                ? 'The points along the way worth naming'
                : `${data.milestones.filter((m) => m.completedAt != null).length} of ${data.milestones.length} reached`
            }
          />
          <Card>
            {data.milestones.map((milestone) => (
              <Row key={milestone.id} gap={theme.spacing.s}>
                <Checkbox
                  checked={milestone.completedAt != null}
                  token={token}
                  onPress={() => {
                    if (!db || milestone.completedAt != null) return;
                    void (async () => {
                      await completeMilestone(db, milestone.id, new Date());
                      completionHaptic(SignalBand.high);
                      refresh();
                      reload();
                    })();
                  }}
                />
                <Txt
                  variant="callout"
                  style={{
                    flex: 1,
                    ...(milestone.completedAt != null ? { textDecorationLine: 'line-through' } : {}),
                  }}
                  tone={milestone.completedAt != null ? 'tertiary' : 'primary'}
                >
                  {milestone.title}
                </Txt>
                {milestone.targetDate ? (
                  <Txt variant="caption" tone="tertiary">
                    {Format.relativeDay(milestone.targetDate)}
                  </Txt>
                ) : null}
              </Row>
            ))}

            {data.milestones.length > 0 ? <Divider /> : null}

            <Row gap={theme.spacing.s}>
              <TextInput
                value={newMilestone}
                onChangeText={setNewMilestone}
                placeholder="Add a milestone"
                placeholderTextColor={theme.color.textTertiary}
                style={{
                  flex: 1,
                  color: theme.color.textPrimary,
                  fontSize: theme.font.callout,
                  paddingVertical: theme.spacing.s,
                }}
                onSubmitEditing={() => void addMilestone()}
                returnKeyType="done"
              />
              {newMilestone.trim().length > 0 ? (
                <Button label="Add" token={token} onPress={() => void addMilestone()} />
              ) : null}
            </Row>
          </Card>
        </View>

        {data.projects.length > 0 ? (
          <View style={{ gap: theme.spacing.m }}>
            <SectionHeader title="Filed under" subtitle="The project this goal sits in" />
            {data.projects.map((project) => (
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
      </Screen>
    </>
  );
}

async function loadGoal(db: SqlDatabase, id: string): Promise<Data> {
  const goal = await getGoal(db, id);
  if (!goal) return EMPTY;

  return {
    goal,
    // The parent, not the old `goal_projects` join: that relation means
    // "projects serving this goal", which points the other way.
    projects: goal.projectId
      ? (await allProjects(db)).filter((project) => project.id === goal.projectId)
      : [],
    milestones: await milestonesFor(db, { goalId: id }),
  };
}
