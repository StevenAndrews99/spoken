import React, { useCallback } from 'react';
import { Pressable, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { Card, Row, Screen, SectionHeader, Txt } from '@/ui/primitives';
import { useApp, useQuery, useTheme } from '@/state/AppProvider';
import type { PaletteToken } from '@/design/theme';
import * as Format from '@/design/format';
import type { SqlDatabase } from '@/db/adapter';
import { unprocessedCaptures, dailyPlanFor, weeklyPlanFor, weeklyReviewFor } from '@/db/repositories/planning';
import { percent } from '@/design/format';

interface PlanData {
  inboxCount: number;
  dailyDone: boolean;
  isRestDay: boolean;
  weeklyDone: boolean;
  reviewDone: boolean;
  reviewRatio: number | null;
}

const EMPTY: PlanData = {
  inboxCount: 0, dailyDone: false, isRestDay: false,
  weeklyDone: false, reviewDone: false, reviewRatio: null,
};

/**
 * The planning hub: the rituals in one place, with the state of each visible
 * so the user knows what is outstanding without opening anything.
 */
export default function PlanScreen() {
  const router = useRouter();
  const theme = useTheme();
  const { profile } = useApp();

  const { data, reload } = useQuery<PlanData>(
    (db) => loadPlan(db, profile?.weekStartsOn ?? 1),
    EMPTY,
    [profile?.weekStartsOn],
  );

  useFocusEffect(useCallback(() => { reload(); }, [reload]));

  return (
    <Screen>
      <SectionHeader title="Plan" subtitle="A few minutes here makes the rest easier" />

      {data.inboxCount > 0 ? (
        <PlanCard
          title="Sort the inbox"
          subtitle={`${data.inboxCount} waiting`}
          token="lavender"
          done={false}
          onPress={() => router.push('/inbox')}
        />
      ) : null}

      <PlanCard
        title="Plan today"
        subtitle={
          data.isRestDay
            ? 'Set aside for rest'
            : data.dailyDone
              ? 'Done — your Big 3 are set'
              : 'Pick the three things that would make today count'
        }
        token="blue"
        done={data.dailyDone}
        onPress={() => router.push('/plan/daily')}
      />

      <PlanCard
        title="Plan the week"
        subtitle={data.weeklyDone ? 'Done' : 'Set the outcomes that matter this week'}
        token="sage"
        done={data.weeklyDone}
        onPress={() => router.push('/plan/weekly')}
      />

      <PlanCard
        title="Review the week"
        subtitle={
          data.reviewDone && data.reviewRatio != null
            ? `Signal ratio ${percent(data.reviewRatio)}`
            : 'See where your energy went'
        }
        token="peach"
        done={data.reviewDone}
        onPress={() => router.push('/plan/review')}
      />

      <PlanCard
        title="Sort quieter work"
        subtitle="Decide what isn't for now"
        token="slate"
        done={false}
        onPress={() => router.push('/noise')}
      />
    </Screen>
  );
}

function PlanCard({
  title, subtitle, token, done, onPress,
}: {
  title: string;
  subtitle: string;
  token: PaletteToken;
  done: boolean;
  onPress: () => void;
}) {
  const theme = useTheme();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={`${title}. ${subtitle}`}>
      <Card padding={theme.spacing.m}>
        <Row gap={theme.spacing.m}>
          <View
            style={{
              width: 40, height: 40, borderRadius: theme.radius.medium,
              backgroundColor: theme.paletteSoft[token],
              alignItems: 'center', justifyContent: 'center',
            }}
          >
            <Txt variant="headline" color={theme.palette[token]}>{done ? '✓' : '›'}</Txt>
          </View>
          <View style={{ flex: 1 }}>
            <Txt variant="headline">{title}</Txt>
            <Txt variant="caption" tone="secondary">{subtitle}</Txt>
          </View>
        </Row>
      </Card>
    </Pressable>
  );
}

async function loadPlan(db: SqlDatabase, weekStartsOn: number): Promise<PlanData> {
  const now = new Date();
  const daily = await dailyPlanFor(db, now);
  const weekly = await weeklyPlanFor(db, now, weekStartsOn);
  const review = await weeklyReviewFor(db, now, weekStartsOn);

  return {
    inboxCount: (await unprocessedCaptures(db)).length,
    dailyDone: daily?.completedAt != null,
    isRestDay: daily?.isRestDay ?? false,
    weeklyDone: weekly?.completedAt != null,
    reviewDone: review?.completedAt != null,
    reviewRatio: review?.snapshot.signalRatio ?? null,
  };
}

export { Format };
