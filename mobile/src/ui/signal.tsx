import React from 'react';
import { Pressable, View } from 'react-native';
import Svg, { Circle, G, Path } from 'react-native-svg';
import { Chip, Row, Txt } from './primitives';
import { useTheme } from '@/state/AppProvider';
import { bandToken, momentumGlyph, momentumToken } from '@/design/signal';
import { asToken, type PaletteToken } from '@/design/theme';
import { SignalBand, bandShortTitle, bandTitle } from '@/domain/signal/band';
import { MomentumState, momentumSummary, momentumTitle } from '@/domain/momentum/momentum';
import {
  spokeDelta, spokeStatus, wheelHasData, type PersonalWheel,
} from '@/domain/analytics/personalWheel';

/**
 * Shows how strong a task's signal is.
 *
 * High signal is stated plainly; low signal and noise are drawn quietly in a
 * neutral grey. Noise is a judgement about timing, not worth, and the styling
 * has to carry that or the whole idea curdles.
 */
export function SignalBadge({
  band,
  score,
  isOverridden = false,
  variant = 'compact',
}: {
  band: SignalBand;
  score?: number;
  isOverridden?: boolean;
  variant?: 'dot' | 'compact' | 'full';
}) {
  const theme = useTheme();
  const token = bandToken(band);
  const prominent = band >= SignalBand.high;

  const label = [
    bandTitle(band),
    score != null ? `score ${Math.round(score)} out of 100` : null,
    isOverridden ? 'set by you' : null,
  ].filter(Boolean).join(', ');

  if (variant === 'dot') {
    return (
      <View
        accessible
        accessibilityLabel={label}
        style={{
          width: 8, height: 8, borderRadius: 4,
          backgroundColor: theme.palette[token],
          opacity: prominent ? 1 : 0.45,
        }}
      />
    );
  }

  if (variant === 'full') {
    return (
      <View
        accessible
        accessibilityLabel={label}
        style={{
          paddingHorizontal: theme.spacing.m,
          paddingVertical: theme.spacing.s,
          borderRadius: theme.radius.pill,
          backgroundColor: theme.paletteSoft[token],
          alignItems: 'center',
        }}
      >
        <Txt variant="caption" color={theme.palette[token]} style={{ fontWeight: '700' }}>
          {isOverridden ? `${bandTitle(band)} · yours` : bandTitle(band)}
        </Txt>
        {score != null ? (
          <Txt variant="caption" tone="tertiary" style={{ fontVariant: ['tabular-nums'] }}>
            {Math.round(score)}
          </Txt>
        ) : null}
      </View>
    );
  }

  return (
    <View accessible accessibilityLabel={label}>
      <Chip label={bandShortTitle(band)} token={token} filled={prominent} />
    </View>
  );
}

/** The five-state momentum readout for a project. */
export function MomentumBadge({
  state,
  showLabel = true,
}: {
  state: MomentumState;
  showLabel?: boolean;
}) {
  const theme = useTheme();
  const token = momentumToken(state);
  return (
    <View
      accessible
      accessibilityLabel={`Momentum: ${momentumTitle(state)}. ${momentumSummary(state)}`}
      style={{
        flexDirection: 'row', alignItems: 'center', gap: theme.spacing.xs,
        paddingHorizontal: theme.spacing.s, paddingVertical: theme.spacing.xs,
        borderRadius: theme.radius.pill, backgroundColor: theme.paletteSoft[token],
      }}
    >
      <Txt variant="caption" color={theme.palette[token]} style={{ fontWeight: '700' }}>
        {momentumGlyph(state)}
      </Txt>
      {showLabel ? (
        <Txt variant="caption" color={theme.palette[token]} style={{ fontWeight: '600' }}>
          {momentumTitle(state)}
        </Txt>
      ) : null}
    </View>
  );
}

/** A ring showing progress from 0 to 1, optionally labelled inside. */
export function ProgressRing({
  progress,
  size = 56,
  strokeWidth = 5,
  token = 'blue',
  label,
}: {
  progress: number;
  size?: number;
  strokeWidth?: number;
  token?: PaletteToken;
  label?: string;
}) {
  const theme = useTheme();
  const clamped = Math.min(Math.max(progress, 0), 1);
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;

  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityValue={{ now: Math.round(clamped * 100), min: 0, max: 100 }}
      style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}
    >
      <Svg width={size} height={size} style={{ position: 'absolute' }}>
        <G rotation={-90} origin={`${size / 2}, ${size / 2}`}>
          <Circle
            cx={size / 2} cy={size / 2} r={radius}
            stroke={theme.paletteSoft[token]} strokeWidth={strokeWidth} fill="none"
          />
          <Circle
            cx={size / 2} cy={size / 2} r={radius}
            stroke={theme.palette[token]} strokeWidth={strokeWidth} fill="none"
            strokeDasharray={`${circumference} ${circumference}`}
            strokeDashoffset={circumference * (1 - clamped)}
            strokeLinecap="round"
          />
        </G>
      </Svg>
      {label ? (
        <Txt variant="caption" style={{ fontWeight: '700', fontVariant: ['tabular-nums'] }}>
          {label}
        </Txt>
      ) : null}
    </View>
  );
}

/**
 * The Personal Wheel.
 *
 * Each spoke's *angular width* is the share of attention the user said they
 * wanted; its *length* is how much of that intention the week actually
 * delivered. A wheel where every wedge reaches the dashed ring is a week that
 * matched its intentions - which is the only thing this chart claims. It does
 * not say the spokes should be equal.
 */
export function WheelChart({
  wheel,
  size = 220,
  colors = {},
}: {
  wheel: PersonalWheel;
  size?: number;
  colors?: Record<string, string>;
}) {
  const theme = useTheme();
  const spokes = wheel.spokes.filter((spoke) => spoke.intendedShare > 0);
  const centre = size / 2;
  /** A wedge reaching this fraction of the radius met its intention exactly. */
  const reference = centre * 0.68;
  /** Beyond this, extra effort stops extending the wedge. */
  const maximumFill = 1.5;

  const description = wheelHasData(wheel)
    ? spokes
        .slice(0, 6)
        .map((s) => `${s.name}, ${Math.round(s.actualShare * 100)} percent of your effort against ${Math.round(s.intendedShare * 100)} percent intended`)
        .join('. ')
    : 'No effort tracked yet this week.';

  let angle = -Math.PI / 2;
  const wedges = spokes.map((spoke) => {
    const sweep = 2 * Math.PI * spoke.intendedShare;
    const fill = Math.min(spoke.actualShare / spoke.intendedShare, maximumFill);
    const token = asToken(colors[spoke.id], 'slate');
    const start = angle;
    angle += sweep;
    return { spoke, start, sweep, fill, token };
  });

  return (
    <View accessible accessibilityLabel="Personal wheel" accessibilityValue={{ text: description }}>
      <Svg width={size} height={size}>
        {/* The reference ring: reaching it means the week matched the plan. */}
        <Circle
          cx={centre} cy={centre} r={reference}
          stroke={theme.color.separator} strokeWidth={1} strokeDasharray="3 4" fill="none"
        />
        {wedges.map(({ spoke, start, sweep, fill, token }) => (
          <React.Fragment key={spoke.id}>
            <Path
              d={wedgePath(centre, reference, start, sweep)}
              stroke={theme.palette[token]}
              strokeOpacity={0.25}
              strokeWidth={1}
              fill="none"
            />
            {fill > 0.02 ? (
              <Path
                d={wedgePath(centre, reference * fill, start, sweep)}
                fill={theme.palette[token]}
                fillOpacity={0.85}
              />
            ) : null}
          </React.Fragment>
        ))}
        <Circle
          cx={centre} cy={centre} r={centre * 0.1}
          fill={theme.color.surface} stroke={theme.color.separator} strokeWidth={1}
        />
      </Svg>
    </View>
  );
}

/** A filled wedge from the centre, with a small gap so spokes stay distinct. */
function wedgePath(centre: number, radius: number, start: number, sweep: number): string {
  const gap = sweep > 0.08 ? 0.025 : 0;
  const from = start + gap;
  const to = start + sweep - gap;
  if (to <= from || radius <= 0) return '';

  const x1 = centre + radius * Math.cos(from);
  const y1 = centre + radius * Math.sin(from);
  const x2 = centre + radius * Math.cos(to);
  const y2 = centre + radius * Math.sin(to);
  const largeArc = to - from > Math.PI ? 1 : 0;

  return `M ${centre} ${centre} L ${x1} ${y1} A ${radius} ${radius} 0 ${largeArc} 1 ${x2} ${y2} Z`;
}

/** The legend under the wheel, naming each spoke and how it went. */
export function WheelLegend({
  wheel,
  colors = {},
}: {
  wheel: PersonalWheel;
  colors?: Record<string, string>;
}) {
  const theme = useTheme();
  return (
    <View style={{ gap: theme.spacing.s }}>
      {wheel.spokes
        .filter((spoke) => spoke.intendedShare > 0)
        .map((spoke) => {
          const status = spokeStatus(spoke);
          const mark =
            status.type === 'onTrack' ? '✓' : status.type === 'underAttended' ? '↓' : '↑';
          const markColor =
            status.type === 'onTrack'
              ? theme.palette.sage
              : status.type === 'underAttended'
                ? theme.color.textTertiary
                : theme.palette.clay;

          return (
            <Row key={spoke.id} gap={theme.spacing.s}>
              <View
                style={{
                  width: 8, height: 8, borderRadius: 4,
                  backgroundColor: theme.palette[asToken(colors[spoke.id], 'slate')],
                }}
              />
              <Txt variant="callout" style={{ flex: 1 }} numberOfLines={1}>{spoke.name}</Txt>
              <Txt variant="caption" tone="secondary" style={{ fontVariant: ['tabular-nums'] }}>
                {Math.round(spoke.actualShare * 100)}% of {Math.round(spoke.intendedShare * 100)}%
              </Txt>
              <Txt variant="caption" color={markColor}>{mark}</Txt>
            </Row>
          );
        })}
    </View>
  );
}

export { spokeDelta };
