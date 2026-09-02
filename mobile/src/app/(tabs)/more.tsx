import React, { useState } from 'react';
import { Alert, Pressable, Switch, TextInput, View } from 'react-native';
import { Button, Card, Divider, Row, Screen, SectionHeader, Txt } from '@/ui/primitives';
import { useApp, useQuery, useTheme } from '@/state/AppProvider';
import { ASSIGNABLE_TOKENS, asToken, type PaletteToken } from '@/design/theme';
import * as Format from '@/design/format';
import type { SqlDatabase } from '@/db/adapter';
import {
  allAreas, allRoles, deleteIdentity, updateIdentity, updateProfile,
} from '@/db/repositories/catalog';
import { allPurchases, allRecurringCosts, toCost, toLine } from '@/db/repositories/purchases';
import type { LifeArea, Role } from '@/db/models';
import { lightHaptic } from '@/ui/task';
import { seedSampleData } from '@/services/seedService';
import { summarise, totalPotential, type FinancialSummary } from '@/domain/purchasing/financials';
import { EMPTY_SUMMARY } from '@/domain/purchasing/financials';

interface Data {
  roles: Role[];
  areas: LifeArea[];
  finance: FinancialSummary;
  purchaseCount: number;
}

export default function MoreScreen() {
  const theme = useTheme();
  const { db, profile, refresh, reloadProfile } = useApp();
  const [isSeeding, setIsSeeding] = useState(false);

  const { data, reload } = useQuery<Data>(loadMore, {
    roles: [], areas: [], finance: EMPTY_SUMMARY, purchaseCount: 0,
  });

  async function loadSample() {
    if (!db) return;
    setIsSeeding(true);
    try {
      await seedSampleData(db);
      await reloadProfile();
      refresh();
      reload();
    } finally {
      setIsSeeding(false);
    }
  }

  return (
    <Screen>
      <View style={{ gap: theme.spacing.m }}>
        <SectionHeader title="Money" />
        <Card>
          <Txt variant="caption" tone="secondary">If you bought everything planned</Txt>
          <Txt variant="metric">{Format.moneyRounded(totalPotential(data.finance))}</Txt>
          <Row gap={theme.spacing.l}>
            <View>
              <Txt variant="headline">{Format.moneyRounded(data.finance.committed)}</Txt>
              <Txt variant="caption" tone="tertiary">committed</Txt>
            </View>
            <View>
              <Txt variant="headline">{Format.moneyRounded(data.finance.planned)}</Txt>
              <Txt variant="caption" tone="tertiary">planned</Txt>
            </View>
            <View>
              <Txt variant="headline">{Format.moneyRounded(data.finance.considering)}</Txt>
              <Txt variant="caption" tone="tertiary">considering</Txt>
            </View>
          </Row>
          {data.finance.monthlyRecurring > 0 ? (
            <Txt variant="caption" tone="secondary">
              Plus {Format.money(data.finance.monthlyRecurring)} a month in subscriptions
              ({Format.moneyRounded(data.finance.annualRecurring)} a year)
            </Txt>
          ) : null}
        </Card>
      </View>

      <View style={{ gap: theme.spacing.m }}>
        <SectionHeader title="Roles" subtitle="Tap one to rename it or change its share" />
        <Card padding={theme.spacing.m}>
          {data.roles.length === 0 ? (
            <Txt variant="caption" tone="secondary">None yet.</Txt>
          ) : (
            data.roles.map((role, index) => (
              <View key={role.id}>
                {index > 0 ? <Divider /> : null}
                <IdentityRow table="roles" item={role} fallbackToken="blue" onChanged={reload} />
              </View>
            ))
          )}
        </Card>
      </View>

      <View style={{ gap: theme.spacing.m }}>
        <SectionHeader title="Life areas" subtitle="Tap one to rename it or change its share" />
        <Card padding={theme.spacing.m}>
          {data.areas.length === 0 ? (
            <Txt variant="caption" tone="secondary">None yet.</Txt>
          ) : (
            data.areas.map((area, index) => (
              <View key={area.id}>
                {index > 0 ? <Divider /> : null}
                <IdentityRow table="areas" item={area} fallbackToken="sage" onChanged={reload} />
              </View>
            ))
          )}
        </Card>
        <Txt variant="caption" tone="tertiary">
          Weights are relative. If one is 30 and another is 15, the first is meant to get twice the
          attention.
        </Txt>
      </View>

      <View style={{ gap: theme.spacing.m }}>
        <SectionHeader title="Settings" />
        <Card>
          <Row>
            <Txt variant="callout" style={{ flex: 1 }}>Show the mascot</Txt>
            <Switch
              value={profile?.showsMascot ?? true}
              onValueChange={async (value) => {
                if (!db) return;
                await updateProfile(db, { showsMascot: value });
                await reloadProfile();
              }}
            />
          </Row>
          <Divider />
          <Txt variant="caption" tone="secondary">
            Everything you write stays on this device. There is no account, no analytics and nothing
            is sold.
          </Txt>
        </Card>

        <Button
          label={isSeeding ? 'Loading…' : 'Load sample data'}
          onPress={() =>
            Alert.alert(
              'Load sample data?',
              'Adds a realistic set of projects, goals, tasks and two weeks of history alongside anything you already have.',
              [
                { text: 'Cancel', style: 'cancel' },
                { text: 'Load', onPress: () => void loadSample() },
              ],
            )
          }
          token="slate"
          disabled={isSeeding}
        />
      </View>
    </Screen>
  );
}

/**
 * A role or life area, and the two numbers that decide the wheel.
 *
 * These were set once during onboarding and then frozen, which quietly made
 * the wheel a picture of who the user used to be. Tapping opens the row in
 * place - no screen to navigate to and come back from for a one-word change.
 */
function IdentityRow({
  table,
  item,
  fallbackToken,
  onChanged,
}: {
  table: 'roles' | 'areas';
  item: Role;
  fallbackToken: PaletteToken;
  onChanged: () => void;
}) {
  const theme = useTheme();
  const { db } = useApp();
  const [isOpen, setIsOpen] = useState(false);
  const [name, setName] = useState(item.name);
  const [weight, setWeight] = useState(item.intendedWeight);
  const [isOnWheel, setIsOnWheel] = useState(item.isOnWheel);

  const token = asToken(item.colorToken, fallbackToken);

  async function save(changes: Partial<{ colorToken: string }> = {}) {
    if (!db) return;
    await updateIdentity(db, table, item.id, {
      name: name.trim() || item.name,
      detail: item.detail,
      symbol: item.symbol,
      colorToken: changes.colorToken ?? item.colorToken,
      intendedWeight: weight,
      isOnWheel,
    });
    lightHaptic();
    onChanged();
  }

  if (!isOpen) {
    return (
      <Pressable
        onPress={() => setIsOpen(true)}
        accessibilityRole="button"
        accessibilityLabel={`Edit ${item.name}`}
      >
        <Row style={{ paddingVertical: theme.spacing.s }}>
          <View
            style={{
              width: 10, height: 10, borderRadius: 5,
              backgroundColor: theme.palette[token],
            }}
          />
          <Txt variant="callout" style={{ flex: 1 }}>{item.name}</Txt>
          {item.isOnWheel ? (
            <Txt variant="caption" tone="tertiary">{Math.round(item.intendedWeight)}</Txt>
          ) : (
            <Txt variant="caption" tone="tertiary">off the wheel</Txt>
          )}
        </Row>
      </Pressable>
    );
  }

  return (
    <View style={{ paddingVertical: theme.spacing.s, gap: theme.spacing.m }}>
      <TextInput
        value={name}
        onChangeText={setName}
        placeholder="Name"
        placeholderTextColor={theme.color.textTertiary}
        style={{
          color: theme.color.textPrimary,
          fontSize: theme.font.callout,
          paddingVertical: theme.spacing.s,
        }}
      />

      <Row>
        <Txt variant="caption" tone="secondary" style={{ flex: 1 }}>On the wheel</Txt>
        <Switch value={isOnWheel} onValueChange={setIsOnWheel} />
      </Row>

      {isOnWheel ? (
        <Row gap={theme.spacing.s}>
          <Txt variant="caption" tone="secondary" style={{ flex: 1 }}>
            Intended share: {Math.round(weight)}
          </Txt>
          <Button label="−5" token="slate" onPress={() => setWeight((w) => Math.max(1, w - 5))} />
          <Button label="+5" token="slate" onPress={() => setWeight((w) => Math.min(100, w + 5))} />
        </Row>
      ) : null}

      <Row gap={theme.spacing.xs} style={{ flexWrap: 'wrap' }}>
        {ASSIGNABLE_TOKENS.map((option) => (
          <Pressable
            key={option}
            onPress={() => void save({ colorToken: option })}
            accessibilityRole="button"
            accessibilityLabel={`Use the ${option} colour`}
            hitSlop={6}
          >
            <View
              style={{
                width: 24, height: 24, borderRadius: 12,
                backgroundColor: theme.palette[option],
                borderWidth: option === token ? 3 : 0,
                borderColor: theme.color.background,
              }}
            />
          </Pressable>
        ))}
      </Row>

      <Row gap={theme.spacing.s} style={{ flexWrap: 'wrap' }}>
        <Button
          label="Save"
          token={token}
          prominent
          onPress={() => {
            setIsOpen(false);
            void save();
          }}
        />
        <Button
          label="Cancel"
          token="slate"
          onPress={() => {
            setName(item.name);
            setWeight(item.intendedWeight);
            setIsOnWheel(item.isOnWheel);
            setIsOpen(false);
          }}
        />
        <Button
          label="Delete"
          token="red"
          onPress={() =>
            Alert.alert(
              `Delete ${item.name}?`,
              'Work already recorded against it keeps its history.',
              [
                { text: 'Cancel', style: 'cancel' },
                {
                  text: 'Delete',
                  style: 'destructive',
                  onPress: () => {
                    if (!db) return;
                    void (async () => {
                      await deleteIdentity(db, table, item.id);
                      lightHaptic();
                      onChanged();
                    })();
                  },
                },
              ],
            )
          }
        />
      </Row>
    </View>
  );
}

async function loadMore(db: SqlDatabase): Promise<Data> {
  const purchases = await allPurchases(db);
  return {
    roles: await allRoles(db),
    areas: await allAreas(db),
    finance: summarise(purchases.map(toLine), (await allRecurringCosts(db)).map(toCost)),
    purchaseCount: purchases.length,
  };
}
