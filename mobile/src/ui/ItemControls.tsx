import React from 'react';
import { View } from 'react-native';
import { Txt } from './primitives';
import { Select, type SelectOption } from './Select';
import { completionHaptic } from './task';
import { useApp, useQuery, useTheme } from '@/state/AppProvider';
import { itemTypeToken } from '@/design/signal';
import { allProjects } from '@/db/repositories/catalog';
import type { Project } from '@/db/models';
import { setItemParent, setItemStatus, type ItemRef } from '@/services/itemService';
import { ITEM_STATUSES, itemStatusTitle, type ItemStatus } from '@/domain/items/item';
import { SignalBand } from '@/domain/signal/band';

/**
 * The two dropdowns every item carries.
 *
 * Kept in one place so a task, a goal, a purchase and an idea are all moved
 * along and refiled with the same gesture - the point of having one vocabulary
 * is lost the moment each screen invents its own controls.
 */
export function ItemControls({ item, onChanged }: { item: ItemRef; onChanged: () => void }) {
  const theme = useTheme();
  const { db, refresh, burstConfetti } = useApp();

  const { data: projects } = useQuery<Project[]>((database) => allProjects(database), []);

  const isProject = item.type === 'project';

  const parentOptions: SelectOption<string | null>[] = [
    { value: null, label: 'None', detail: 'Stands on its own' },
    ...projects
      // A project cannot be its own parent, and this is where that would
      // otherwise be offered.
      .filter((project) => project.id !== item.id)
      .map((project) => ({
        value: project.id as string | null,
        label: project.name,
        token: itemTypeToken('project'),
      })),
  ];

  const statusOptions: SelectOption<ItemStatus>[] = ITEM_STATUSES.map((status) => ({
    value: status,
    label: itemStatusTitle(status),
  }));

  return (
    <View style={{ gap: theme.spacing.m }}>
      <Select
        label="Status"
        value={item.status}
        options={statusOptions}
        onChange={(status) => {
          if (!db) return;
          void (async () => {
            await setItemStatus(db, item, status);
            // Only on the way in. Re-picking Done on something already done is
            // not an achievement, and neither is moving one back.
            if (status === 'done' && item.status !== 'done') {
              completionHaptic(SignalBand.high);
              burstConfetti();
            }
            refresh();
            onChanged();
          })();
        }}
      />

      {isProject ? (
        <Txt variant="caption" tone="tertiary">
          Projects sit at the top — everything else files under one.
        </Txt>
      ) : (
        <Select
          label="Parent item"
          value={item.parentId}
          options={parentOptions}
          onChange={(parentId) => {
            if (!db) return;
            void (async () => {
              await setItemParent(db, item, parentId);
              refresh();
              onChanged();
            })();
          }}
          placeholder="None"
        />
      )}
    </View>
  );
}
