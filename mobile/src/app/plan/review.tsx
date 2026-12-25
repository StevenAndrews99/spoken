import React, { useState } from 'react';
import { TextInput, View } from 'react-native';
import { Stack, useRouter } from 'expo-router';
import { Button, Card, MascotMessage, ProgressBar, Row, Screen, SectionHeader, StatTile, Txt } from '@/ui/primitives';
import { WheelChart, WheelLegend } from '@/ui/signal';
import { useApp, useQuery, useTheme } from '@/state/AppProvider';
import { asToken } from '@/design/theme';
import * as Format from '@/design/format';
import type { SqlDatabase } from '@/db/adapter';
import { saveReviewAnswer, weeklyReviewFor, reviewAnswers } from '@/db/repositories/planning';
import { emptySnapshot, type WeeklyReviewSnapshot } from '@/db/models';
import { buildSnapshot, effortByProject, finishWeeklyReview } from '@/services/planningService';
import { personalWheelIn, signalRatioTrend, spokeColors, type ProjectEffort } from '@/services/progressService';
import {
  EMPTY_WHEEL, mostNeglectedSpoke, wheelHasData, type PersonalWheel,
} from '@/domain/analytics/personalWheel';
import { ratioSummary, trendChange, type SignalRatioTrend } from '@/domain/analytics/signalRatio';
import { startOfWeek, weekContaining } from '@/domain/core/dates';

/**
 * The reflection questions, phrased as things a person would actually ask
 * themselves rather than as a performance appraisal.
 */
const PROMPTS = [
  { key: 'biggestProgress', question: 'What created the most progress?', core: true },
  { key: 'timeWithoutValue', question: 'What took time without giving much back?', core: true },
  { key: 'deservesMore', question: 'What deserves more attention next week?', core: true },
  { key: 'shouldStop', question: 'What should you stop doing?', core: false },
  { key: 'avoiding', question: 'What are you avoiding?', core: false },
  { key: 'shouldDelegate', question: 'What could someone else do?', core: false },
] as const;

interface Data {
  snapshot: WeeklyReviewSnapshot;
  wheel: PersonalWheel;
  colors: Record<string, string>;
  trend: SignalRatioTrend | null;
  effort: ProjectEffort[];
  answers: Record<string, string>;
}

const EMPTY: Data = {
  snapshot: emptySnapshot(), wheel: EMPTY_WHEEL, colors: {}, trend: null, effort: [], answers: {},
};

/**
 * The weekly review: what actually happened, then a few honest questions.
 *
 * Numbers first, reflection second, and every prompt is optional. The point is
 * to notice one or two things, not to audit yourself.
 */
export default function WeeklyReviewScreen() {
  const router = useRouter();
  const theme = useTheme();
  const { db, profile, refresh, celebrate } = useApp();
  const weekStartsOn = profile?.weekStartsOn ?? 1;

  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [showAll, setShowAll] = useState(false);

  const { data } = useQuery<Data>(
    (database) => loadReview(database, weekStartsOn), EMPTY, [weekStartsOn],
  );

  const merged = { ...data.answers, ...answers };
  const change = data.trend ? trendChange(data.trend) : null;
  const prompts = showAll ? PROMPTS : PROMPTS.filter((prompt) => prompt.core);

  async function finish() {
    if (!db) return;
    const review = await weeklyReviewFor(db, new Date(), weekStartsOn, true);
    if (review) {
      for (const [key, text] of Object.entries(merged)) {
        if (text.trim() !== '') await saveReviewAnswer(db, review.id, key, text);
      }
    }
    const { award } = await finishWeeklyReview(db, new Date(), weekStartsOn);
    celebrate({ title: 'Week reviewed', message: 'Worth the ten minutes.', experience: award.amount });
    refresh();
    router.back();
  }

  return (
    <>
      <Stack.Screen options={{ title: 'Your week' }} />
      <Screen>
        <Txt variant="title">{Format.weekLabel(startOfWeek(new Date(), weekStartsOn))}</Txt>
        <MascotMessage message="Let's see where your energy went." token="lavender" />

        <Card>
          <Row align="flex-start">
            <View style={{ flex: 1 }}>
              <Txt variant="metric">
                {data.snapshot.signalRatio == null ? '—' : Format.percent(data.snapshot.signalRatio)}
              </Txt>
              <Txt variant="caption" tone="secondary">Signal ratio</Txt>
            </View>
            {change != null && Math.abs(change) >= 0.01 ? (
              <Txt
                variant="callout"
                color={change > 0 ? theme.palette.sage : theme.color.textTertiary}
              >
                {change > 0 ? '↑' : '↓'} {Format.percent(Math.abs(change))}
              </Txt>
            ) : null}
          </Row>
          {data.trend ? (
            <Txt variant="callout" tone="secondary">{ratioSummary(data.trend.current)}</Txt>
          ) : null}
          {data.snapshot.intentionalMinutes > 0 ? (
            <Txt variant="caption" tone="tertiary">
              {Format.longDuration(data.snapshot.intentionalMinutes * 60)} of deliberate time
              isn&apos;t counted here — resting isn&apos;t noise.
            </Txt>
          ) : null}
        </Card>

        <SectionHeader title="What happened" />
        <Row gap={theme.spacing.m}>
          <StatTile value={String(data.snapshot.meaningfulTasksCompleted)} label="meaningful" token="sage" />
          <StatTile value={String(data.snapshot.tasksCompleted)} label="finished" token="blue" />
          <StatTile value={`${Math.round(data.snapshot.focusMinutes / 60)}h`} label="focused" token="lavender" />
        </Row>
        <Row gap={theme.spacing.m}>
          <StatTile value={String(data.snapshot.milestonesReached)} label="milestones" token="peach" />
          <StatTile value={String(data.snapshot.projectsProgressed)} label="projects moved" token="clay" />
          <StatTile value={`+${data.snapshot.experienceEarned}`} label="XP" token="yellow" />
        </Row>

        <View style={{ gap: theme.spacing.m }}>
          <SectionHeader title="Where it went" subtitle="Against what you said you wanted" />
          <Card>
            <View style={{ alignItems: 'center' }}>
              <WheelChart wheel={data.wheel} size={180} colors={data.colors} />
            </View>
            {wheelHasData(data.wheel) ? (
              <>
                <WheelLegend wheel={data.wheel} colors={data.colors} />
                {mostNeglectedSpoke(data.wheel) ? (
                  <Txt variant="caption" tone="secondary">
                    {mostNeglectedSpoke(data.wheel)?.name} got the least of what you intended for it.
                  </Txt>
                ) : null}
              </>
            ) : (
              <Txt variant="caption" tone="secondary">Nothing tracked against a role or area yet.</Txt>
            )}
          </Card>
        </View>

        {data.effort.length > 0 ? (
          <View style={{ gap: theme.spacing.m }}>
            <SectionHeader title="By project" />
            <Card>
              {data.effort.slice(0, 6).map((entry) => (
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

        {/* The things worth noticing, stated plainly and without reproach. */}
        {data.snapshot.stalledProjectNames.length > 0 ||
        data.snapshot.repeatedlyPostponedTitles.length > 0 ? (
          <View style={{ gap: theme.spacing.m }}>
            <SectionHeader title="Worth noticing" />
            <Card>
              {data.snapshot.stalledProjectNames.length > 0 ? (
                <>
                  <Txt variant="headline" tone="secondary">Gone quiet</Txt>
                  <Txt variant="callout">{data.snapshot.stalledProjectNames.join(', ')}</Txt>
                </>
              ) : null}
              {data.snapshot.repeatedlyPostponedTitles.length > 0 ? (
                <>
                  <Txt variant="headline" tone="secondary">Keeps getting pushed</Txt>
                  {data.snapshot.repeatedlyPostponedTitles.map((title) => (
                    <Txt key={title} variant="callout">{title}</Txt>
                  ))}
                </>
              ) : null}
            </Card>
          </View>
        ) : null}

        <View style={{ gap: theme.spacing.m }}>
          <SectionHeader title="A few questions" subtitle="Answer any, skip the rest" />
          {prompts.map((prompt) => (
            <Card key={prompt.key}>
              <Txt variant="headline">{prompt.question}</Txt>
              <TextInput
                value={merged[prompt.key] ?? ''}
                onChangeText={(value) => setAnswers((current) => ({ ...current, [prompt.key]: value }))}
                multiline
                placeholder="Optional"
                placeholderTextColor={theme.color.textTertiary}
                style={{
                  color: theme.color.textPrimary,
                  fontSize: theme.font.body,
                  minHeight: 56,
                  paddingVertical: theme.spacing.s,
                }}
              />
            </Card>
          ))}
          {!showAll ? (
            <Button label="More questions" onPress={() => setShowAll(true)} token="slate" />
          ) : null}
        </View>

        <Button label="Finish" onPress={() => void finish()} prominent />
      </Screen>
    </>
  );
}

async function loadReview(db: SqlDatabase, weekStartsOn: number): Promise<Data> {
  const now = new Date();
  const week = weekContaining(now, weekStartsOn);
  const review = await weeklyReviewFor(db, now, weekStartsOn);

  return {
    snapshot: await buildSnapshot(db, now, weekStartsOn),
    wheel: await personalWheelIn(db, week),
    colors: await spokeColors(db),
    trend: await signalRatioTrend(db, now, weekStartsOn),
    effort: await effortByProject(db, week),
    answers: review ? await reviewAnswers(db, review.id) : {},
  };
}
