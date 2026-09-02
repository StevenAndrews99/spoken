import React, { useState } from 'react';
import { Pressable, TextInput, View } from 'react-native';
import { Stack, useRouter } from 'expo-router';
import { Button, Card, Row, Screen, Txt } from '@/ui/primitives';
import { Select, type SelectOption } from '@/ui/Select';
import { ItemTypeChip } from '@/ui/item';
import { lightHaptic } from '@/ui/task';
import { useApp, useQuery, useTheme } from '@/state/AppProvider';
import { itemTypeToken } from '@/design/signal';
import { allProjects } from '@/db/repositories/catalog';
import { createCapture } from '@/db/repositories/planning';
import type { Project } from '@/db/models';
import { createItem, itemRoute, type ItemRef } from '@/services/itemService';
import {
  ITEM_STATUSES, ITEM_TYPES, itemStatusTitle, itemTypeTitle,
  type ItemStatus, type ItemType,
} from '@/domain/items/item';

/** The extra choice the form offers: a thought that has no type yet. */
type FormType = ItemType | 'unsorted';

/**
 * Where everything gets made.
 *
 * Picking a type here creates the real thing - a project chosen in this sheet
 * is a project, not a note that has to be promoted from the inbox on a second
 * screen. "Not sure yet" is still a first-class answer, and it is the only one
 * that lands in the inbox, which is what the inbox is actually for.
 */
export default function CreateScreen() {
  const router = useRouter();
  const theme = useTheme();
  const { db, refresh } = useApp();

  const [type, setType] = useState<FormType>('task');
  const [title, setTitle] = useState('');
  const [detail, setDetail] = useState('');
  const [parentId, setParentId] = useState<string | null>(null);
  const [status, setStatus] = useState<ItemStatus>('notStarted');
  const [recent, setRecent] = useState<ItemRef[]>([]);

  const { data: projects } = useQuery<Project[]>((database) => allProjects(database), []);

  const trimmed = title.trim();
  const isUnsorted = type === 'unsorted';
  // A project is the top of the tree, so it has nothing to sit under.
  const canHaveParent = !isUnsorted && type !== 'project';

  const typeOptions: SelectOption<FormType>[] = [
    ...ITEM_TYPES.map((option) => ({
      value: option as FormType,
      label: itemTypeTitle(option),
      token: itemTypeToken(option),
    })),
    {
      value: 'unsorted' as FormType,
      label: 'Not sure yet',
      detail: 'Goes to the inbox to decide later',
      token: 'slate' as const,
    },
  ];

  const parentOptions: SelectOption<string | null>[] = [
    { value: null, label: 'None', detail: 'Stands on its own' },
    ...projects.map((project) => ({
      value: project.id as string | null,
      label: project.name,
      token: itemTypeToken('project'),
    })),
  ];

  const statusOptions: SelectOption<ItemStatus>[] = ITEM_STATUSES.map((option) => ({
    value: option,
    label: itemStatusTitle(option),
  }));

  async function create() {
    if (!db || trimmed === '') return;

    if (isUnsorted) {
      await createCapture(db, trimmed, 'unsorted');
    } else {
      const created = await createItem(db, {
        type, title: trimmed, detail, status, parentId: canHaveParent ? parentId : null,
      });
      setRecent((current) => [created, ...current].slice(0, 4));
    }

    lightHaptic();
    // Cleared, but the type and parent stay put: entering five tasks for one
    // project should not mean setting the same two dropdowns five times.
    setTitle('');
    setDetail('');
    refresh();
  }

  return (
    <>
      <Stack.Screen options={{ title: 'New item' }} />
      <Screen>
        <Select
          label="Item type"
          value={type}
          options={typeOptions}
          onChange={(next) => {
            setType(next);
            if (next === 'project' || next === 'unsorted') setParentId(null);
          }}
        />

        <View style={{ gap: theme.spacing.xs }}>
          <Txt variant="caption" tone="tertiary" style={{ fontWeight: '600' }}>TITLE</Txt>
          <TextInput
            value={title}
            onChangeText={setTitle}
            placeholder={isUnsorted ? "What's on your mind?" : 'A short name for it'}
            placeholderTextColor={theme.color.textTertiary}
            autoFocus
            multiline
            style={{
              fontSize: theme.font.title,
              fontWeight: '600',
              color: theme.color.textPrimary,
              minHeight: 60,
              padding: theme.spacing.m,
              backgroundColor: theme.color.surface,
              borderRadius: theme.radius.medium,
            }}
          />
        </View>

        {!isUnsorted ? (
          <>
            <View style={{ gap: theme.spacing.xs }}>
              <Txt variant="caption" tone="tertiary" style={{ fontWeight: '600' }}>
                DESCRIPTION
              </Txt>
              <TextInput
                value={detail}
                onChangeText={setDetail}
                placeholder="Optional"
                placeholderTextColor={theme.color.textTertiary}
                multiline
                style={{
                  fontSize: theme.font.body,
                  color: theme.color.textPrimary,
                  minHeight: 70,
                  padding: theme.spacing.m,
                  backgroundColor: theme.color.surface,
                  borderRadius: theme.radius.medium,
                }}
              />
            </View>

            <Select
              label="Parent item"
              value={parentId}
              options={parentOptions}
              onChange={setParentId}
              placeholder="None"
              disabled={!canHaveParent}
            />
            {!canHaveParent ? (
              <Txt variant="caption" tone="tertiary">
                Projects sit at the top — everything else files under one.
              </Txt>
            ) : null}

            <Select
              label="Status"
              value={status}
              options={statusOptions}
              onChange={setStatus}
            />
          </>
        ) : null}

        <Row gap={theme.spacing.m}>
          <Button label="Done" onPress={() => router.back()} token="slate" style={{ flex: 1 }} />
          <Button
            label="Create"
            onPress={() => void create()}
            prominent
            disabled={trimmed === ''}
            style={{ flex: 1 }}
          />
        </Row>

        {recent.length > 0 ? (
          <Card padding={theme.spacing.m}>
            <Txt variant="caption" tone="tertiary">Just created</Txt>
            {recent.map((item) => (
              <Pressable
                key={`${item.type}-${item.id}`}
                onPress={() => router.push(itemRoute(item))}
                accessibilityRole="button"
                accessibilityLabel={`Open ${item.title}`}
              >
                <Row gap={theme.spacing.s} style={{ paddingVertical: theme.spacing.xs }}>
                  <Txt variant="callout" style={{ flex: 1 }} numberOfLines={1}>{item.title}</Txt>
                  <ItemTypeChip type={item.type} />
                </Row>
              </Pressable>
            ))}
          </Card>
        ) : null}
      </Screen>
    </>
  );
}
