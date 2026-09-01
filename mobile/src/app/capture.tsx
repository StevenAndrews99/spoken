import React, { useState } from 'react';
import { TextInput, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Button, Card, Row, Screen, Txt } from '@/ui/primitives';
import { lightHaptic } from '@/ui/task';
import { useApp, useTheme } from '@/state/AppProvider';
import { createCapture } from '@/db/repositories/planning';
import type { CaptureKind } from '@/db/models';

const KINDS: { value: CaptureKind; label: string }[] = [
  { value: 'unsorted', label: 'Unsorted' },
  { value: 'task', label: 'Task' },
  { value: 'idea', label: 'Idea' },
  { value: 'goal', label: 'Goal' },
  { value: 'project', label: 'Project' },
  { value: 'purchase', label: 'Purchase' },
];

/**
 * Universal capture. One field, one button, no decisions.
 *
 * Classification is deliberately absent. Making someone choose a project
 * before they can write "call the electrician" is how inboxes stop getting
 * used. Everything lands unsorted and gets sorted later.
 */
export default function CaptureScreen() {
  const router = useRouter();
  const theme = useTheme();
  const { db, refresh } = useApp();

  const [text, setText] = useState('');
  const [kind, setKind] = useState<CaptureKind>('unsorted');
  const [recent, setRecent] = useState<string[]>([]);

  const trimmed = text.trim();

  async function capture() {
    if (!db || trimmed === '') return;
    await createCapture(db, trimmed, kind);
    lightHaptic();
    // Clear and keep focus so several thoughts can go in at once.
    setRecent((current) => [trimmed, ...current].slice(0, 3));
    setText('');
    setKind('unsorted');
    refresh();
  }

  return (
    <Screen>
      <TextInput
        value={text}
        onChangeText={setText}
        placeholder="What's on your mind?"
        placeholderTextColor={theme.color.textTertiary}
        autoFocus
        multiline
        onSubmitEditing={() => void capture()}
        style={{
          fontSize: theme.font.title,
          color: theme.color.textPrimary,
          minHeight: 80,
          padding: theme.spacing.m,
          backgroundColor: theme.color.surface,
          borderRadius: theme.radius.medium,
        }}
      />

      {/* Offered, never required. Unsorted is a perfectly good answer. */}
      <Row gap={theme.spacing.s} style={{ flexWrap: 'wrap' }}>
        {KINDS.map((option) => (
          <Button
            key={option.value}
            label={option.label}
            onPress={() => setKind(option.value)}
            token={kind === option.value ? 'blue' : 'slate'}
            prominent={kind === option.value}
          />
        ))}
      </Row>

      <Row gap={theme.spacing.m}>
        <Button label="Done" onPress={() => router.back()} token="slate" style={{ flex: 1 }} />
        <Button label="Add" onPress={() => void capture()} prominent disabled={trimmed === ''} style={{ flex: 1 }} />
      </Row>

      {recent.length > 0 ? (
        <Card padding={theme.spacing.m}>
          <Txt variant="caption" tone="tertiary">Just added</Txt>
          {recent.map((item, index) => (
            <Txt key={`${item}-${index}`} variant="caption" tone="secondary" numberOfLines={1}>
              ✓ {item}
            </Txt>
          ))}
        </Card>
      ) : null}
    </Screen>
  );
}
