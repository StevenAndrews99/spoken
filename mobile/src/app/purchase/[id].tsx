import React, { useState } from 'react';
import { Alert, TextInput, View } from 'react-native';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { Button, Card, Divider, Row, Screen, SectionHeader, Txt } from '@/ui/primitives';
import { ItemControls } from '@/ui/ItemControls';
import { ItemTypeChip } from '@/ui/item';
import { lightHaptic } from '@/ui/task';
import { useApp, useQuery, useTheme } from '@/state/AppProvider';
import * as Format from '@/design/format';
import type { SqlDatabase } from '@/db/adapter';
import { deletePurchase, getPurchase, updatePurchase } from '@/db/repositories/purchases';
import { getProject } from '@/db/repositories/catalog';
import type { Project, Purchase } from '@/db/models';
import type { ItemRef } from '@/services/itemService';
import { purchaseStatusToItem } from '@/domain/items/item';
import { parseMoney, toDecimalString } from '@/domain/purchasing/money';
import { purchaseStatusTitle } from '@/domain/purchasing/purchasing';

interface Data {
  purchase: Purchase | null;
  parent: Project | null;
}

const EMPTY: Data = { purchase: null, parent: null };

/**
 * One thing you are thinking about buying.
 *
 * The total is shown rather than the unit price, because the number that
 * matters when deciding is what actually leaves the account - tax and shipping
 * included, quantity applied.
 */
export default function PurchaseDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const theme = useTheme();
  const { db, refresh } = useApp();

  const [isEditing, setIsEditing] = useState(false);
  const [draftName, setDraftName] = useState<string | null>(null);
  const [draftDetail, setDraftDetail] = useState<string | null>(null);
  const [draftPrice, setDraftPrice] = useState<string | null>(null);
  const [draftVendor, setDraftVendor] = useState<string | null>(null);

  const { data, reload } = useQuery<Data>((database) => loadPurchase(database, id), EMPTY, [id]);

  const purchase = data.purchase;
  if (!purchase) {
    return (
      <>
        <Stack.Screen options={{ title: '' }} />
        <Screen><Txt variant="callout" tone="secondary">This purchase no longer exists.</Txt></Screen>
      </>
    );
  }

  const total =
    purchase.unitPrice * purchase.quantity + purchase.estimatedTax + purchase.estimatedShipping;

  const ref: ItemRef = {
    id: purchase.id,
    type: 'purchase',
    title: purchase.name,
    detail: purchase.detail,
    status: purchaseStatusToItem(purchase.status),
    colorToken: 'peach',
    parentId: purchase.projectId,
    createdAt: purchase.createdAt,
  };

  async function save() {
    if (!db || !purchase) return;
    await updatePurchase(db, purchase.id, {
      name: (draftName ?? purchase.name).trim() || purchase.name,
      detail: draftDetail ?? purchase.detail,
      vendor: draftVendor ?? purchase.vendor,
      // Left alone when the field was never touched, so a blank edit cannot
      // quietly zero a price.
      ...(draftPrice == null ? {} : { unitPrice: parseMoney(draftPrice) }),
    });
    setIsEditing(false);
    setDraftName(null);
    setDraftDetail(null);
    setDraftPrice(null);
    setDraftVendor(null);
    lightHaptic();
    refresh();
    reload();
  }

  return (
    <>
      <Stack.Screen options={{ title: '' }} />
      <Screen>
        <Card>
          <Row align="flex-start" gap={theme.spacing.s}>
            {isEditing ? (
              <TextInput
                value={draftName ?? purchase.name}
                onChangeText={setDraftName}
                style={{
                  flex: 1,
                  color: theme.color.textPrimary,
                  fontSize: theme.font.title,
                  fontWeight: '700',
                }}
              />
            ) : (
              <Txt variant="title" style={{ flex: 1 }}>{purchase.name}</Txt>
            )}
            <ItemTypeChip type="purchase" />
          </Row>

          <Txt variant="metric">{Format.money(total)}</Txt>
          <Txt variant="caption" tone="tertiary">
            {purchaseStatusTitle(purchase.status)}
            {purchase.quantity > 1 ? ` · ${purchase.quantity} × ${Format.money(purchase.unitPrice)}` : ''}
            {data.parent ? ` · under ${data.parent.name}` : ''}
          </Txt>

          {isEditing ? (
            <>
              <Divider />
              <Txt variant="caption" tone="tertiary" style={{ fontWeight: '600' }}>UNIT PRICE</Txt>
              <TextInput
                value={draftPrice ?? toDecimalString(purchase.unitPrice)}
                onChangeText={setDraftPrice}
                keyboardType="decimal-pad"
                style={{
                  color: theme.color.textPrimary,
                  fontSize: theme.font.headline,
                  paddingVertical: theme.spacing.s,
                }}
              />
              <Txt variant="caption" tone="tertiary" style={{ fontWeight: '600' }}>VENDOR</Txt>
              <TextInput
                value={draftVendor ?? purchase.vendor}
                onChangeText={setDraftVendor}
                placeholder="Optional"
                placeholderTextColor={theme.color.textTertiary}
                style={{
                  color: theme.color.textPrimary,
                  fontSize: theme.font.callout,
                  paddingVertical: theme.spacing.s,
                }}
              />
              <Txt variant="caption" tone="tertiary" style={{ fontWeight: '600' }}>DESCRIPTION</Txt>
              <TextInput
                value={draftDetail ?? purchase.detail}
                onChangeText={setDraftDetail}
                placeholder="Optional"
                placeholderTextColor={theme.color.textTertiary}
                multiline
                style={{
                  color: theme.color.textSecondary,
                  fontSize: theme.font.body,
                  minHeight: 60,
                  paddingVertical: theme.spacing.s,
                }}
              />
            </>
          ) : (
            <>
              {purchase.vendor ? (
                <Txt variant="callout" tone="secondary">{purchase.vendor}</Txt>
              ) : null}
              {purchase.detail ? (
                <Txt variant="body" tone="secondary">{purchase.detail}</Txt>
              ) : null}
            </>
          )}

          <Row gap={theme.spacing.s} style={{ flexWrap: 'wrap' }}>
            {isEditing ? (
              <>
                <Button label="Save" onPress={() => void save()} token="peach" prominent />
                <Button
                  label="Cancel"
                  token="slate"
                  onPress={() => {
                    setIsEditing(false);
                    setDraftName(null);
                    setDraftDetail(null);
                    setDraftPrice(null);
                    setDraftVendor(null);
                  }}
                />
              </>
            ) : (
              <Button label="Edit" token="slate" onPress={() => setIsEditing(true)} />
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
            Alert.alert('Delete this purchase?', 'It cannot be brought back.', [
              { text: 'Cancel', style: 'cancel' },
              {
                text: 'Delete',
                style: 'destructive',
                onPress: () => {
                  if (!db) return;
                  void (async () => {
                    await deletePurchase(db, purchase.id);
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

async function loadPurchase(db: SqlDatabase, id: string): Promise<Data> {
  const purchase = await getPurchase(db, id);
  if (!purchase) return EMPTY;
  return {
    purchase,
    parent: purchase.projectId ? await getProject(db, purchase.projectId) : null,
  };
}
