import React, { useCallback, useState } from 'react';
import { View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { Button, Card, ProgressBar, Row, Screen, SectionHeader, StatTile, Txt } from '@/ui/primitives';
import { ProgressRing, WheelChart, WheelLegend } from '@/ui/signal';
import { useApp, useQuery, useTheme } from '@/state/AppProvider';
import { asToken } from '@/design/theme';
import * as Format from '@/design/format';
import type { SqlDatabase } from '@/db/adapter';
import { allAchievements, ensureGamification } from '@/db/repositories/activity';
import type { Achievement } from '@/db/models';
import {
  countOf, effortByProject, experienceEarned, meaningfulCompletions, minutesOf,
  personalWheelIn, signalRatioIn, signalRatioTrend, spokeColors, type ProjectEffort,
} from '@/services/progressService';
import {
  EMPTY_WHEEL, mostNeglectedSpoke, wheelAlignmentScore, wheelHasData, type PersonalWheel,
} from '@/domain/analytics/personalWheel';
import {
  EMPTY_SIGNAL_RATIO, ratioPercentage, ratioSummary, trendAverage,
  type SignalRatio, type SignalRatioTrend,
} from '@/domain/analytics/signalRatio';
import {
  experienceLevel, experienceRemaining, levelProgress, makeExperienceProfile,
} from '@/domain/gamification/experience';
import { addDays, makeRange } from '@/domain/core/dates';

type Period = 'week' | 'month' | 'quarter' | 'year';
const PERIOD_DAYS: Record<Period, number> = { week: 7, month: 30, quarter: 91, year: 365 };

interface Data {
  ratio: SignalRatio;
  trend: SignalRatioTrend | null;
  wheel: PersonalWheel;
  colors: Record<string, string>;
  effort: ProjectEffort[];
  completed: number;
  meaningful: number;
  focusHours: number;
  experience: number;
  totalExperience: number;
  streak: number;
  protectedDays: number;
  achievements: Achievement[];
}

const EMPTY: Data = {
  ratio: EMPTY_SIGNAL_RATIO, trend: null, wheel: EMPTY_WHEEL, colors: {}, effort: [],
  completed: 0, meaningful: 0, focusHours: 0, experience: 0, totalExperience: 0,
  streak: 0, protectedDays: 0, achievements: [],
};

/**
 * Where your time and energy actually went.
 *
 * This screen exists to make one distinction visible: activity is not
 * progress. So the numbers are weighted by signal and by time, never by task
 * count, and anything the user deliberately set aside is excluded rather than
 * counted against them.
 */
export default function ProgressScreen() {
  const theme = useTheme();
  const { profile } = useApp();
  const [period, setPeriod] = useState<Period>('week');

  const { data, reload } = useQuery<Data>(
    (db) => loadProgress(db, period, profile?.weekStartsOn ?? 1),
    EMPTY,
    [period, profile?.weekStartsOn],
  );

  useFocusEffect(useCallback(() => { reload(); }, [reload]));

  const experience = makeExperienceProfile(data.totalExperience);
  const percentage = ratioPercentage(data.ratio);
  const average = data.trend ? trendAverage(data.trend) : null;

  return (
    <Screen>
      <Row gap={theme.spacing.xs}>
        {(Object.keys(PERIOD_DAYS) as Period[]).map((option) => (
          <Button
            key={option}
            label={option[0].toUpperCase() + option.slice(1)}
            onPress={() => setPeriod(option)}
            token={period === option ? 'blue' : 'slate'}
            prominent={period === option}
            style={{ flex: 1 }}
          />
        ))}
      </Row>

      <Card>
        <Row align="flex-start">
          <View style={{ flex: 1 }}>
            <Txt variant="metric">{percentage == null ? '—' : `${percentage}%`}</Txt>
            <Txt variant="caption" tone="secondary">Signal ratio</Txt>
          </View>
          {average != null ? (
            <View style={{ alignItems: 'flex-end' }}>
              <Txt variant="headline" tone="secondary">{Format.percent(average)}</Txt>
              <Txt variant="caption" tone="tertiary">4-week average</Txt>
            </View>
          ) : null}
        </Row>
        <Txt variant="callout" tone="secondary">{ratioSummary(data.ratio)}</Txt>
        {data.ratio.intentionalDuration > 0 ? (
          <Txt variant="caption" tone="tertiary">
            {Format.longDuration(data.ratio.intentionalDuration)} of deliberate time sits outside
            this figure.
          </Txt>
        ) : null}
        <Txt variant="caption" tone="tertiary">A direction, not a grade.</Txt>
      </Card>

      <Row gap={theme.spacing.m}>
        <StatTile value={String(data.meaningful)} label="meaningful" token="sage" />
        <StatTile value={String(data.completed)} label="finished" token="blue" />
        <StatTile value={`${Math.round(data.focusHours)}h`} label="focused" token="lavender" />
      </Row>

      <View style={{ gap: theme.spacing.m }}>
        <SectionHeader title="Your wheel" subtitle="Intended attention against actual attention" />
        <Card>
          <View style={{ alignItems: 'center' }}>
            <WheelChart wheel={data.wheel} size={210} colors={data.colors} />
          </View>
          {wheelHasData(data.wheel) ? (
            <>
              <Txt variant="headline">{Math.round(wheelAlignmentScore(data.wheel))}% aligned</Txt>
              <WheelLegend wheel={data.wheel} colors={data.colors} />
              {mostNeglectedSpoke(data.wheel) ? (
                <Txt variant="caption" tone="secondary">
                  {mostNeglectedSpoke(data.wheel)?.name} got the least of what you intended for it.
                </Txt>
              ) : null}
              <Txt variant="caption" tone="tertiary">
                Wedges reaching the dashed ring got the share you intended. This isn&apos;t about
                making them equal.
              </Txt>
            </>
          ) : (
            <Txt variant="caption" tone="secondary">
              Complete some work with a role or life area attached and this fills in.
            </Txt>
          )}
        </Card>
      </View>

      {data.effort.length > 0 ? (
        <View style={{ gap: theme.spacing.m }}>
          <SectionHeader title="Where the hours went" />
          <Card>
            {data.effort.slice(0, 8).map((entry) => (
              <View key={entry.name} style={{ gap: theme.spacing.xs }}>
                <Row>
                  <Txt variant="callout" style={{ flex: 1 }} numberOfLines={1}>{entry.name}</Txt>
                  <Txt variant="caption" tone="secondary">{Format.duration(entry.duration)}</Txt>
                </Row>
                <ProgressBar
                  progress={entry.duration / Math.max(1, data.effort[0].duration)}
                  token={asToken(entry.colorToken)}
                  height={4}
                />
              </View>
            ))}
          </Card>
        </View>
      ) : null}

      <View style={{ gap: theme.spacing.m }}>
        <SectionHeader title="Progress" />
        <Card>
          <Row gap={theme.spacing.l}>
            <ProgressRing
              progress={levelProgress(experience)}
              size={64}
              token="yellow"
              label={String(experienceLevel(experience))}
            />
            <View style={{ flex: 1, gap: 2 }}>
              <Txt variant="headline">Level {experienceLevel(experience)}</Txt>
              <Txt variant="caption" tone="secondary">
                {experienceRemaining(experience)} XP to the next
              </Txt>
              {data.streak > 0 ? (
                <Txt variant="caption" color={theme.palette.peach}>
                  {data.streak === 1 ? '1 day running' : `${data.streak} days running`}
                </Txt>
              ) : null}
              {data.protectedDays > 0 ? (
                <Txt variant="caption" tone="tertiary">
                  {data.protectedDays} rest {data.protectedDays === 1 ? 'day' : 'days'} kept it going
                </Txt>
              ) : null}
            </View>
          </Row>
        </Card>
      </View>

      {data.achievements.length > 0 ? (
        <View style={{ gap: theme.spacing.m }}>
          <SectionHeader title="Marks along the way" />
          {data.achievements.map((achievement) => (
            <Card key={achievement.id} padding={theme.spacing.m}>
              <Txt variant="headline">{achievement.title}</Txt>
              <Txt variant="caption" tone="secondary">{achievement.detail}</Txt>
            </Card>
          ))}
        </View>
      ) : null}
    </Screen>
  );
}

async function loadProgress(
  db: SqlDatabase,
  period: Period,
  weekStartsOn: number,
): Promise<Data> {
  const now = new Date();
  const range = makeRange(addDays(now, -PERIOD_DAYS[period]), addDays(now, 1));
  const gamification = await ensureGamification(db);

  return {
    ratio: await signalRatioIn(db, range),
    trend: await signalRatioTrend(db, now, weekStartsOn),
    wheel: await personalWheelIn(db, range),
    colors: await spokeColors(db),
    effort: await effortByProject(db, range),
    completed: await countOf(db, 'taskCompleted', range),
    meaningful: await meaningfulCompletions(db, range),
    focusHours: (await minutesOf(db, 'focusSessionCompleted', range)) / 60,
    experience: await experienceEarned(db, range),
    totalExperience: gamification.totalExperience,
    streak: gamification.currentStreak,
    protectedDays: gamification.protectedDays,
    achievements: await allAchievements(db),
  };
}
