import React, { useCallback, useState } from 'react';
import { Alert, Pressable, Switch, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { Button, Card, Divider, Row, Screen, SectionHeader, Txt } from '@/ui/primitives';
import { useApp, useQuery, useTheme } from '@/state/AppProvider';
import { asToken } from '@/design/theme';
import * as Format from '@/design/format';
import type { SqlDatabase } from '@/db/adapter';
import { allAreas, allRoles, updateProfile } from '@/db/repositories/catalog';
import { allPurchases, allRecurringCosts, toCost, toLine } from '@/db/repositories/purchases';
import type { LifeArea, Role } from '@/db/models';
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
  const router = useRouter();
  const theme = useTheme();
  const { db, profile, refresh, reloadProfile } = useApp();
  const [isSeeding, setIsSeeding] = useState(false);

  const { data, reload } = useQuery<Data>(loadMore, {
    roles: [], areas: [], finance: EMPTY_SUMMARY, purchaseCount: 0,
  });
  useFocusEffect(useCallback(() => { reload(); }, [reload]));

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
        <SectionHeader title="Roles" subtitle="The responsibilities you carry" />
        <Card padding={theme.spacing.m}>
          {data.roles.length === 0 ? (
            <Txt variant="caption" tone="secondary">None yet.</Txt>
          ) : (
            data.roles.map((role, index) => (
              <View key={role.id}>
                {index > 0 ? <Divider /> : null}
                <Row style={{ paddingVertical: theme.spacing.s }}>
                  <View
                    style={{
                      width: 10, height: 10, borderRadius: 5,
                      backgroundColor: theme.palette[asToken(role.colorToken)],
                    }}
                  />
                  <Txt variant="callout" style={{ flex: 1 }}>{role.name}</Txt>
                  {role.isOnWheel ? (
                    <Txt variant="caption" tone="tertiary">{Math.round(role.intendedWeight)}</Txt>
                  ) : null}
                </Row>
              </View>
            ))
          )}
        </Card>
      </View>

      <View style={{ gap: theme.spacing.m }}>
        <SectionHeader title="Life areas" subtitle="What you want to keep developing" />
        <Card padding={theme.spacing.m}>
          {data.areas.length === 0 ? (
            <Txt variant="caption" tone="secondary">None yet.</Txt>
          ) : (
            data.areas.map((area, index) => (
              <View key={area.id}>
                {index > 0 ? <Divider /> : null}
                <Row style={{ paddingVertical: theme.spacing.s }}>
                  <View
                    style={{
                      width: 10, height: 10, borderRadius: 5,
                      backgroundColor: theme.palette[asToken(area.colorToken, 'sage')],
                    }}
                  />
                  <Txt variant="callout" style={{ flex: 1 }}>{area.name}</Txt>
                  {area.isOnWheel ? (
                    <Txt variant="caption" tone="tertiary">{Math.round(area.intendedWeight)}</Txt>
                  ) : null}
                </Row>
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

async function loadMore(db: SqlDatabase): Promise<Data> {
  const purchases = await allPurchases(db);
  return {
    roles: await allRoles(db),
    areas: await allAreas(db),
    finance: summarise(purchases.map(toLine), (await allRecurringCosts(db)).map(toCost)),
    purchaseCount: purchases.length,
  };
}
