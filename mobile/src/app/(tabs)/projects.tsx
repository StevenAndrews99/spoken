import React, { useCallback, useState } from 'react';
import { Pressable, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { Button, Card, EmptyState, ProgressBar, Row, Screen, SectionHeader, Txt } from '@/ui/primitives';
import { MomentumBadge, ProgressRing } from '@/ui/signal';
import { useQuery, useTheme } from '@/state/AppProvider';
import { asToken } from '@/design/theme';
import * as Format from '@/design/format';
import type { SqlDatabase } from '@/db/adapter';
import { allGoals, allProjects } from '@/db/repositories/catalog';
import { allTasks } from '@/db/repositories/tasks';
import { goalStatusIsOpen, projectStatusIsOpen, taskStatusIsOpen, type Goal, type Project, type Task } from '@/db/models';

interface Data {
  projects: Project[];
  goals: Goal[];
  tasks: Task[];
}

/**
 * Projects and goals share a tab because they answer the same question from
 * two directions: a project is what you are doing, a goal is what you are
 * doing it for. Split apart, they stop referring to each other.
 */
export default function ProjectsScreen() {
  const router = useRouter();
  const theme = useTheme();
  const [segment, setSegment] = useState<'projects' | 'goals'>('projects');

  const { data, reload } = useQuery<Data>(loadData, { projects: [], goals: [], tasks: [] });
  useFocusEffect(useCallback(() => { reload(); }, [reload]));

  const projects = data.projects.filter((project) => projectStatusIsOpen(project.status));
  const goals = data.goals.filter((goal) => goalStatusIsOpen(goal.status));

  return (
    <Screen>
      <Row gap={theme.spacing.s}>
        <Button
          label="Projects"
          onPress={() => setSegment('projects')}
          token={segment === 'projects' ? 'blue' : 'slate'}
          prominent={segment === 'projects'}
          style={{ flex: 1 }}
        />
        <Button
          label="Goals"
          onPress={() => setSegment('goals')}
          token={segment === 'goals' ? 'blue' : 'slate'}
          prominent={segment === 'goals'}
          style={{ flex: 1 }}
        />
      </Row>

      {segment === 'projects' ? (
        projects.length === 0 ? (
          <EmptyState
            title="No projects yet"
            message="A project is anything with more than one step and an end in sight."
          />
        ) : (
          projects.map((project) => {
            const projectTasks = data.tasks.filter((task) => task.projectId === project.id);
            const counted = projectTasks.filter((task) => task.status !== 'archived');
            const doneCount = counted.filter((task) => task.status === 'completed').length;
            const progress = counted.length === 0 ? 0 : doneCount / counted.length;

            return (
              <Pressable key={project.id} onPress={() => router.push(`/project/${project.id}`)}>
                <Card>
                  <Row gap={theme.spacing.m}>
                    <View style={{ flex: 1 }}>
                      <Txt variant="headline">{project.name}</Txt>
                      {project.targetDate ? (
                        <Txt variant="caption" tone="secondary">
                          Target {Format.relativeDay(project.targetDate)}
                        </Txt>
                      ) : null}
                    </View>
                    <MomentumBadge state={project.momentumState} showLabel={false} />
                  </Row>
                  <ProgressBar progress={progress} token={asToken(project.colorToken)} />
                  <Txt variant="caption" tone="tertiary">
                    {counted.filter((task) => taskStatusIsOpen(task.status)).length} open
                  </Txt>
                </Card>
              </Pressable>
            );
          })
        )
      ) : goals.length === 0 ? (
        <EmptyState
          title="No goals yet"
          message="What outcome are you working toward? Goals are results, not tasks."
        />
      ) : (
        goals.map((goal) => (
          <Card key={goal.id}>
            <Row gap={theme.spacing.l}>
              <ProgressRing
                progress={goalProgress(goal)}
                size={54}
                token={asToken(goal.colorToken, 'lavender')}
                label={Format.percent(goalProgress(goal))}
              />
              <View style={{ flex: 1, gap: 2 }}>
                <Txt variant="headline">{goal.title}</Txt>
                {goal.targetDate ? (
                  <Txt variant="caption" tone="secondary">By {Format.relativeDay(goal.targetDate)}</Txt>
                ) : null}
                {goal.targetValue != null ? (
                  <Txt variant="caption" tone="tertiary">
                    {Format.metric(goal.currentValue ?? 0)} of {Format.metric(goal.targetValue, goal.unit)}
                  </Txt>
                ) : null}
                {goal.motivation ? (
                  <Txt variant="caption" tone="secondary" numberOfLines={2}>“{goal.motivation}”</Txt>
                ) : null}
              </View>
            </Row>
          </Card>
        ))
      )}
    </Screen>
  );
}

export function goalProgress(goal: Goal): number {
  if (goal.status === 'completed') return 1;
  if (goal.manualProgress != null) return Math.min(1, Math.max(0, goal.manualProgress));
  if (goal.targetValue != null && goal.targetValue !== 0) {
    return Math.min(1, Math.max(0, (goal.currentValue ?? 0) / goal.targetValue));
  }
  return 0;
}

async function loadData(db: SqlDatabase): Promise<Data> {
  return {
    projects: (await allProjects(db)).sort((a, b) => b.momentumScore - a.momentumScore),
    goals: await allGoals(db),
    tasks: await allTasks(db),
  };
}
