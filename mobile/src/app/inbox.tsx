import React, { useState } from 'react';
import { Stack, useRouter } from 'expo-router';
import { Button, Card, Chip, EmptyState, Row, Screen, SectionHeader, Txt } from '@/ui/primitives';
import { lightHaptic } from '@/ui/task';
import { useApp, useQuery, useTheme } from '@/state/AppProvider';
import { itemTypeToken } from '@/design/signal';
import * as Format from '@/design/format';
import {
  deleteCapture, markCaptureProcessed, unprocessedCaptures,
} from '@/db/repositories/planning';
import type { Capture, CaptureKind } from '@/db/models';
import { createItem } from '@/services/itemService';
import { ITEM_TYPES, itemTypeTitle, type ItemType } from '@/domain/items/item';

/** Captures made before the create sheet could make the real thing. */
function typeFor(kind: CaptureKind): ItemType | null {
  return (ITEM_TYPES as readonly string[]).includes(kind) ? (kind as ItemType) : null;
}

/**
 * The last stop for thoughts with no type yet.
 *
 * Everything else is now made directly in the create sheet, so what lands here
 * is only what the user genuinely could not classify at the time. The job of
 * this screen is one decision per card, and then it should be empty.
 */
export default function InboxScreen() {
  const router = useRouter();
  const theme = useTheme();
  const { db, refresh } = useApp();
  const [reconsidering, setReconsidering] = useState<string[]>([]);

  const { data, reload } = useQuery<Capture[]>(
    (database) => unprocessedCaptures(database), [],
  );

  async function convert(capture: Capture, into: ItemType) {
    if (!db) return;

    const created = await createItem(db, { type: into, title: capture.text });
    await markCaptureProcessed(db, capture.id, into, created.id);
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
            message="Anything you jot down without a type lands here, so you can write it now and decide later."
            actionLabel="New item"
            onAction={() => router.push('/capture')}
          />
        ) : (
          <>
            <SectionHeader
              title={`${data.length} to sort`}
              subtitle="Decide what each one actually is"
            />
            {data.map((capture) => {
              const known = typeFor(capture.kind);
              const showChooser = known == null || reconsidering.includes(capture.id);

              return (
                <Card key={capture.id}>
                  {/* The thought itself is the point of this screen, so it
                      gets the full width and the largest type on the card.
                      Everything else is a footnote to it. */}
                  <Txt variant="title">{capture.text}</Txt>

                  <Row gap={theme.spacing.s} align="center">
                    {known ? (
                      <Chip label={itemTypeTitle(known)} token={itemTypeToken(known)} />
                    ) : null}
                    <Txt variant="caption" tone="tertiary">
                      {Format.relativeDay(capture.createdAt)}
                    </Txt>
                  </Row>

                  <Row gap={theme.spacing.s} style={{ flexWrap: 'wrap' }}>
                    {showChooser ? (
                      ITEM_TYPES.map((option) => (
                        <Button
                          key={option}
                          label={itemTypeTitle(option)}
                          token={itemTypeToken(option)}
                          prominent={option === known}
                          onPress={() => void convert(capture, option)}
                        />
                      ))
                    ) : (
                      <>
                        <Button
                          label={`Add as ${itemTypeTitle(known).toLowerCase()}`}
                          token={itemTypeToken(known)}
                          prominent
                          onPress={() => void convert(capture, known)}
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
