import React from 'react';
import { Pressable, View } from 'react-native';
import { Chip, Row, Txt } from './primitives';
import { useTheme } from '@/state/AppProvider';
import { itemStatusToken, itemTypeToken } from '@/design/signal';
import { HIT_SIZE } from '@/design/theme';
import { itemStatusTitle, itemTypeTitle, type ItemStatus, type ItemType } from '@/domain/items/item';
import type { ItemRef } from '@/services/itemService';

export function ItemTypeChip({ type }: { type: ItemType }) {
  return <Chip label={itemTypeTitle(type)} token={itemTypeToken(type)} />;
}

export function ItemStatusChip({ status }: { status: ItemStatus }) {
  return <Chip label={itemStatusTitle(status)} token={itemStatusToken(status)} filled={false} />;
}

/**
 * One item in a mixed list.
 *
 * The same row whatever the item is, because a project's contents are a mixed
 * list by definition and reading it should not mean learning four layouts.
 * The title leads; the type and stage are the footnotes.
 */
export function ItemRow({ item, onPress }: { item: ItemRef; onPress: () => void }) {
  const theme = useTheme();
  const isDone = item.status === 'done';

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${itemTypeTitle(item.type)}: ${item.title}, ${itemStatusTitle(item.status)}`}
      style={({ pressed }) => ({
        minHeight: HIT_SIZE,
        paddingVertical: theme.spacing.s,
        gap: theme.spacing.xs,
        opacity: pressed ? 0.7 : 1,
      })}
    >
      <Txt
        variant="headline"
        tone={isDone ? 'tertiary' : 'primary'}
        numberOfLines={2}
        style={isDone ? { textDecorationLine: 'line-through' } : undefined}
      >
        {item.title}
      </Txt>
      <Row gap={theme.spacing.s} style={{ flexWrap: 'wrap' }}>
        <ItemTypeChip type={item.type} />
        <ItemStatusChip status={item.status} />
      </Row>
    </Pressable>
  );
}

/** A grouped list of items, used wherever a mixed set needs a heading. */
export function ItemList({
  items,
  onOpen,
}: {
  items: readonly ItemRef[];
  onOpen: (item: ItemRef) => void;
}) {
  const theme = useTheme();
  return (
    <View style={{ gap: theme.spacing.xs }}>
      {items.map((item) => (
        <ItemRow key={`${item.type}-${item.id}`} item={item} onPress={() => onOpen(item)} />
      ))}
    </View>
  );
}
