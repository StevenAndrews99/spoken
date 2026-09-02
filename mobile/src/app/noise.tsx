import React, { useState } from 'react';
import { Pressable } from 'react-native';
import { Stack, useRouter } from 'expo-router';
import { Button, Card, EmptyState, Row, Screen, SectionHeader, Txt } from '@/ui/primitives';
import { lightHaptic } from '@/ui/task';
import { useApp, useQuery, useTheme } from '@/state/AppProvider';
import type { SqlDatabase } from '@/db/adapter';
import { allTasks } from '@/db/repositories/tasks';
import type { Task } from '@/db/models';
import { lowSignalWork } from '@/services/signalService';
import { moveToSomeday, postponeTask, removeTask, setManualBand } from '@/services/taskService';
import { SignalBand } from '@/domain/signal/band';
import { addDays } from '@/domain/core/dates';

/**
 * A dedicated pass over the quieter work.
 *
 * The tone matters more than the mechanics. These items are not failures, and
 * calling them noise to the user's face would be both rude and wrong - most are
 * fine things that simply are not for right now. So the screen says "quieter"
 * and offers a decision.
 */
export default function NoiseFilterScreen() {
  const router = useRouter();
  const theme = useTheme();
  const { db, refresh } = useApp();
  const [handled, setHandled] = useState<string[]>([]);

  const { data } = useQuery<Task[]>(
    async (database) => lowSignalWork(await allTasks(database)), [],
  );

  const items = data.filter((task) => !handled.includes(task.id));

  async function act(task: Task, action: 'keep' | 'promote' | 'later' | 'someday' | 'delete') {
    if (!db) return;

    if (action === 'promote') await setManualBand(db, task.id, SignalBand.high);
    if (action === 'later') await postponeTask(db, task.id, addDays(new Date(), 7));
    if (action === 'someday') await moveToSomeday(db, task.id);
    if (action === 'delete') await removeTask(db, task.id);

    lightHaptic();
    // Hide the row for this pass rather than re-sorting the list under the
    // user's finger mid-review.
    setHandled((current) => [...current, task.id]);
    refresh();
  }

  return (
    <>
      <Stack.Screen options={{ title: 'Quieter work' }} />
      <Screen>
        {items.length === 0 ? (
          <EmptyState
            title="Nothing to sort"
            message="Your open work is all pulling in a useful direction right now."
          />
        ) : (
          <>
            <SectionHeader
              title={`${items.length} quieter items`}
              subtitle="None of these are wrong. They're just not competing well for today."
            />
            {items.map((task) => (
              <Card key={task.id}>
                {/* Deciding often needs the detail — what this actually was,
                    what it is waiting on — so the title opens the task. */}
                <Pressable
                  onPress={() => router.push(`/task/${task.id}`)}
                  accessibilityRole="button"
                  accessibilityLabel={`Open ${task.title}`}
                >
                  <Txt variant="headline">{task.title}</Txt>
                  {task.postponementCount > 0 ? (
                    <Txt variant="caption" tone="tertiary">pushed {task.postponementCount}×</Txt>
                  ) : null}
                </Pressable>
                <Row gap={theme.spacing.s} style={{ flexWrap: 'wrap' }}>
                  <Button label="Keep" onPress={() => void act(task, 'keep')} token="slate" />
                  <Button label="Promote" onPress={() => void act(task, 'promote')} token="blue" />
                  <Button label="Later" onPress={() => void act(task, 'later')} token="sage" />
                  <Button label="Someday" onPress={() => void act(task, 'someday')} token="lavender" />
                  <Button label="Delete" onPress={() => void act(task, 'delete')} token="peach" />
                </Row>
              </Card>
            ))}
          </>
        )}
      </Screen>
    </>
  );
}
