import React, { useState } from 'react';
import { Alert, TextInput, View } from 'react-native';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { Button, Card, Row, Screen, SectionHeader, Txt } from '@/ui/primitives';
import { ItemControls } from '@/ui/ItemControls';
import { ItemTypeChip } from '@/ui/item';
import { lightHaptic } from '@/ui/task';
import { useApp, useQuery, useTheme } from '@/state/AppProvider';
import * as Format from '@/design/format';
import type { SqlDatabase } from '@/db/adapter';
import { getIdea, deleteIdea, updateIdea } from '@/db/repositories/ideas';
import { getProject } from '@/db/repositories/catalog';
import type { Idea, Project } from '@/db/models';
import { createItem } from '@/services/itemService';
import type { ItemRef } from '@/services/itemService';

interface Data {
  idea: Idea | null;
  parent: Project | null;
}

const EMPTY: Data = { idea: null, parent: null };

/**
 * One idea.
 *
 * An idea earns no experience and carries no signal score on purpose: it is
 * not work yet. The most useful thing this screen does is turn one into a
 * task, which is the moment it starts counting.
 */
export default function IdeaDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const theme = useTheme();
  const { db, refresh } = useApp();

  const [isEditing, setIsEditing] = useState(false);
  const [draftTitle, setDraftTitle] = useState<string | null>(null);
  const [draftDetail, setDraftDetail] = useState<string | null>(null);

  const { data, reload } = useQuery<Data>((database) => loadIdea(database, id), EMPTY, [id]);

  const idea = data.idea;
  if (!idea) {
    return (
      <>
        <Stack.Screen options={{ title: '' }} />
        <Screen><Txt variant="callout" tone="secondary">This idea no longer exists.</Txt></Screen>
      </>
    );
  }

  const ref: ItemRef = {
    id: idea.id,
    type: 'idea',
    title: idea.title,
    detail: idea.detail,
    status: idea.status,
    colorToken: idea.colorToken,
    parentId: idea.projectId,
    createdAt: idea.createdAt,
  };

  async function save() {
    if (!db || !idea) return;
    await updateIdea(db, idea.id, {
      title: (draftTitle ?? idea.title).trim() || idea.title,
      detail: draftDetail ?? idea.detail,
    });
    setIsEditing(false);
    setDraftTitle(null);
    setDraftDetail(null);
    lightHaptic();
    refresh();
    reload();
  }

  async function promote() {
    if (!db || !idea) return;
    const task = await createItem(db, {
      type: 'task',
      title: idea.title,
      detail: idea.detail,
      status: 'notStarted',
      parentId: idea.projectId,
    });
    await deleteIdea(db, idea.id);
    lightHaptic();
    refresh();
    router.replace(`/task/${task.id}`);
  }

  return (
    <>
      <Stack.Screen options={{ title: '' }} />
      <Screen>
        <Card>
          <Row align="flex-start" gap={theme.spacing.s}>
            {isEditing ? (
              <TextInput
                value={draftTitle ?? idea.title}
                onChangeText={setDraftTitle}
                style={{
                  flex: 1,
                  color: theme.color.textPrimary,
                  fontSize: theme.font.title,
                  fontWeight: '700',
                }}
              />
            ) : (
              <Txt variant="title" style={{ flex: 1 }}>{idea.title}</Txt>
            )}
            <ItemTypeChip type="idea" />
          </Row>

          {isEditing ? (
            <TextInput
              value={draftDetail ?? idea.detail}
              onChangeText={setDraftDetail}
              placeholder="Description"
              placeholderTextColor={theme.color.textTertiary}
              multiline
              style={{
                color: theme.color.textSecondary,
                fontSize: theme.font.body,
                padding: theme.spacing.m,
                backgroundColor: theme.color.background,
                borderRadius: theme.radius.medium,
                minHeight: 70,
              }}
            />
          ) : idea.detail ? (
            <Txt variant="body" tone="secondary">{idea.detail}</Txt>
          ) : null}

          <Txt variant="caption" tone="tertiary">
            Noted {Format.relativeDay(idea.createdAt)}
            {data.parent ? ` · under ${data.parent.name}` : ''}
          </Txt>

          <Row gap={theme.spacing.s} style={{ flexWrap: 'wrap' }}>
            {isEditing ? (
              <>
                <Button label="Save" onPress={() => void save()} token="yellow" prominent />
                <Button
                  label="Cancel"
                  token="slate"
                  onPress={() => {
                    setIsEditing(false);
                    setDraftTitle(null);
                    setDraftDetail(null);
                  }}
                />
              </>
            ) : (
              <>
                <Button label="Make it a task" onPress={() => void promote()} token="blue" prominent />
                <Button label="Edit" token="slate" onPress={() => setIsEditing(true)} />
              </>
            )}
          </Row>
        </Card>

        <View style={{ gap: theme.spacing.m }}>
          <SectionHeader title="Details" />
          <Card>
            <ItemControls item={ref} onChanged={reload} />
          </Card>
        </View>

        <Button
          label="Delete"
          token="red"
          onPress={() =>
            Alert.alert('Delete this idea?', 'It cannot be brought back.', [
              { text: 'Cancel', style: 'cancel' },
              {
                text: 'Delete',
                style: 'destructive',
                onPress: () => {
                  if (!db) return;
                  void (async () => {
                    await deleteIdea(db, idea.id);
                    lightHaptic();
                    refresh();
                    router.back();
                  })();
                },
              },
            ])
          }
        />
      </Screen>
    </>
  );
}

async function loadIdea(db: SqlDatabase, id: string): Promise<Data> {
  const idea = await getIdea(db, id);
  if (!idea) return EMPTY;
  return {
    idea,
    parent: idea.projectId ? await getProject(db, idea.projectId) : null,
  };
}
