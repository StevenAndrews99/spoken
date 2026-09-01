import React, { useCallback, useState } from 'react';
import { Pressable, View } from 'react-native';
import { Stack, useFocusEffect } from 'expo-router';
import { Button, Card, EmptyState, Row, Screen, SectionHeader, Txt } from '@/ui/primitives';
import { lightHaptic } from '@/ui/task';
import { useApp, useQuery, useTheme } from '@/state/AppProvider';
import * as Format from '@/design/format';
import type { SqlDatabase } from '@/db/adapter';
import {
  deleteCapture, markCaptureProcessed, unprocessedCaptures,
} from '@/db/repositories/planning';
import { createGoal, createProject } from '@/db/repositories/catalog';
import { createPurchase } from '@/db/repositories/purchases';
import type { Capture } from '@/db/models';
import { addTask, moveToSomeday } from '@/services/taskService';

/**
 * Where captured thoughts get decided on.
 *
 * Each item offers the decision right there: make it something, park it, or
 * let it go. None of it is required to clear the inbox.
 */
export default function InboxScreen() {
  const theme = useTheme();
  const { db, refresh } = useApp();

  const { data, reload } = useQuery<Capture[]>(
    (database) => unprocessedCaptures(database), [],
  );
  useFocusEffect(useCallback(() => { reload(); }, [reload]));

  async function convert(capture: Capture, into: 'task' | 'project' | 'goal' | 'purchase' | 'someday') {
    if (!db) return;

    if (into === 'task' || into === 'someday') {
      const task = await addTask(db, { title: capture.text, status: 'active' });
      if (into === 'someday') await moveToSomeday(db, task.id);
      await markCaptureProcessed(db, capture.id, 'task', task.id);
    } else if (into === 'project') {
      const id = await createProject(db, { name: capture.text });
      await markCaptureProcessed(db, capture.id, 'project', id);
    } else if (into === 'goal') {
      const id = await createGoal(db, { title: capture.text });
      await markCaptureProcessed(db, capture.id, 'goal', id);
    } else {
      const id = await createPurchase(db, { name: capture.text });
      await markCaptureProcessed(db, capture.id, 'purchase', id);
    }

    lightHaptic();
    refresh();
    reload();
  }

  async function discard(capture: Capture) {
    if (!db) return;
    await deleteCapture(db, capture.id);
    refresh();
    reload();
  }

  return (
    <>
      <Stack.Screen options={{ title: 'Inbox' }} />
      <Screen>
        {data.length === 0 ? (
          <EmptyState
            title="Inbox is clear"
            message="Anything you jot down lands here first, so you can write it now and decide later."
          />
        ) : (
          <>
            <SectionHeader
              title={`${data.length} to sort`}
              subtitle="Decide what each one actually is"
            />
            {data.map((capture) => (
              <Card key={capture.id}>
                <Txt variant="body">{capture.text}</Txt>
                <Txt variant="caption" tone="tertiary">{Format.relativeDay(capture.createdAt)}</Txt>
                <Row gap={theme.spacing.s} style={{ flexWrap: 'wrap' }}>
                  <Button label="Task" onPress={() => void convert(capture, 'task')} token="blue" />
                  <Button label="Project" onPress={() => void convert(capture, 'project')} token="sage" />
                  <Button label="Goal" onPress={() => void convert(capture, 'goal')} token="lavender" />
                  <Button label="Purchase" onPress={() => void convert(capture, 'purchase')} token="peach" />
                  <Button label="Someday" onPress={() => void convert(capture, 'someday')} token="slate" />
                  <Button label="Delete" onPress={() => void discard(capture)} token="slate" />
                </Row>
              </Card>
            ))}
          </>
        )}
      </Screen>
    </>
  );
}
