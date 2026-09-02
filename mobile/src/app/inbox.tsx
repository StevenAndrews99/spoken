import React, { useState } from 'react';
import { View } from 'react-native';
import { Stack } from 'expo-router';
import { Button, Card, Chip, EmptyState, Row, Screen, SectionHeader, Txt } from '@/ui/primitives';
import { lightHaptic } from '@/ui/task';
import { useApp, useQuery, useTheme } from '@/state/AppProvider';
import { captureKindLabel, captureKindToken } from '@/design/signal';
import * as Format from '@/design/format';
import {
  deleteCapture, markCaptureProcessed, unprocessedCaptures,
} from '@/db/repositories/planning';
import { createGoal, createProject } from '@/db/repositories/catalog';
import { createPurchase } from '@/db/repositories/purchases';
import type { Capture, CaptureKind } from '@/db/models';
import { addTask } from '@/services/taskService';

/**
 * The kinds a capture can actually become.
 *
 * `idea` and `note` are deliberately absent: there is nowhere for them to go
 * yet, so a capture marked as either still gets the full chooser rather than a
 * button that quietly turns it into something else.
 */
const DESTINATIONS = ['task', 'project', 'goal', 'purchase'] as const;
type Destination = (typeof DESTINATIONS)[number];

function destinationFor(kind: CaptureKind): Destination | null {
  return (DESTINATIONS as readonly string[]).includes(kind) ? (kind as Destination) : null;
}

/**
 * Where captured thoughts get decided on.
 *
 * An item captured as a task already knows what it is, so it is not asked
 * again — it shows one action and gets out of the way. Only genuinely
 * unsorted items get the full set of choices.
 */
export default function InboxScreen() {
  const theme = useTheme();
  const { db, refresh } = useApp();
  const [reconsidering, setReconsidering] = useState<string[]>([]);

  const { data, reload } = useQuery<Capture[]>(
    (database) => unprocessedCaptures(database), [],
  );

  async function convert(capture: Capture, into: Destination) {
    if (!db) return;

    let resultId: string;
    if (into === 'task') {
      resultId = (await addTask(db, { title: capture.text, status: 'active' })).id;
    } else if (into === 'project') {
      resultId = await createProject(db, { name: capture.text });
    } else if (into === 'goal') {
      resultId = await createGoal(db, { title: capture.text });
    } else {
      resultId = await createPurchase(db, { name: capture.text });
    }

    await markCaptureProcessed(db, capture.id, into, resultId);
    lightHaptic();
    refresh();
    reload();
  }

  async function discard(capture: Capture) {
    if (!db) return;
    await deleteCapture(db, capture.id);
    lightHaptic();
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
            {data.map((capture) => {
              const destination = destinationFor(capture.kind);
              const showChooser = destination == null || reconsidering.includes(capture.id);

              return (
                <Card key={capture.id}>
                  {/* The thought itself is the point of this screen, so it
                      gets the full width and the largest type on the card.
                      Everything else is a footnote to it. */}
                  <Txt variant="title">{capture.text}</Txt>

                  <Row gap={theme.spacing.s} align="center">
                    {capture.kind !== 'unsorted' ? (
                      <Chip
                        label={captureKindLabel(capture.kind)}
                        token={captureKindToken(capture.kind)}
                      />
                    ) : null}
                    <Txt variant="caption" tone="tertiary">
                      {Format.relativeDay(capture.createdAt)}
                    </Txt>
                  </Row>

                  <Row gap={theme.spacing.s} style={{ flexWrap: 'wrap' }}>
                    {showChooser ? (
                      DESTINATIONS.map((option) => (
                        <Button
                          key={option}
                          label={captureKindLabel(option)}
                          token={captureKindToken(option)}
                          prominent={option === destination}
                          onPress={() => void convert(capture, option)}
                        />
                      ))
                    ) : (
                      <>
                        <Button
                          label={`Add as ${captureKindLabel(destination).toLowerCase()}`}
                          token={captureKindToken(destination)}
                          prominent
                          onPress={() => void convert(capture, destination)}
                        />
                        {/* An escape hatch, not a prompt: you already said what
                            this was, so changing your mind takes one extra tap. */}
                        <Button
                          label="Change"
                          token="slate"
                          onPress={() =>
                            setReconsidering((current) => [...current, capture.id])
                          }
                        />
                      </>
                    )}
                    <Button label="Delete" token="red" onPress={() => void discard(capture)} />
                  </Row>
                </Card>
              );
            })}
          </>
        )}
      </Screen>
    </>
  );
}
