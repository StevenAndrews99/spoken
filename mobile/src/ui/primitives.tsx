import React from 'react';
import {
  ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View,
  type StyleProp, type TextStyle, type ViewStyle,
} from 'react-native';
import { useTheme } from '@/state/AppProvider';
import { HIT_SIZE, type PaletteToken } from '@/design/theme';

export function Screen({
  children,
  scroll = true,
  contentStyle,
}: {
  children: React.ReactNode;
  scroll?: boolean;
  contentStyle?: StyleProp<ViewStyle>;
}) {
  const theme = useTheme();
  const base = { flex: 1, backgroundColor: theme.color.background };

  if (!scroll) return <View style={[base, contentStyle]}>{children}</View>;
  return (
    <ScrollView
      style={base}
      contentContainerStyle={[
        { padding: theme.spacing.l, paddingBottom: theme.spacing.xxxl * 2, gap: theme.spacing.xl },
        contentStyle,
      ]}
      keyboardShouldPersistTaps="handled"
    >
      {children}
    </ScrollView>
  );
}

/** The standard container. One soft shadow, one radius, one padding scale. */
export function Card({
  children,
  style,
  padding,
}: {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  padding?: number;
}) {
  const theme = useTheme();
  return (
    <View
      style={[
        {
          backgroundColor: theme.color.surface,
          borderRadius: theme.radius.card,
          padding: padding ?? theme.spacing.l,
          gap: theme.spacing.m,
          // A single soft shadow. Never stacked, never oversized.
          shadowColor: '#000',
          shadowOpacity: theme.scheme === 'dark' ? 0.3 : 0.06,
          shadowRadius: 10,
          shadowOffset: { width: 0, height: 2 },
          elevation: 2,
        },
        style,
      ]}
    >
      {children}
    </View>
  );
}

type TextVariant = 'largeTitle' | 'title' | 'headline' | 'body' | 'callout' | 'caption' | 'metric';
type TextTone = 'primary' | 'secondary' | 'tertiary';

export function Txt({
  children,
  variant = 'body',
  tone = 'primary',
  color,
  style,
  numberOfLines,
  accessibilityRole,
  accessibilityLabel,
}: {
  children: React.ReactNode;
  variant?: TextVariant;
  tone?: TextTone;
  color?: string;
  style?: StyleProp<TextStyle>;
  numberOfLines?: number;
  accessibilityRole?: 'header' | 'text' | 'link';
  accessibilityLabel?: string;
}) {
  const theme = useTheme();
  const sizes: Record<TextVariant, number> = {
    largeTitle: theme.font.largeTitle,
    title: theme.font.title,
    headline: theme.font.headline,
    body: theme.font.body,
    callout: theme.font.callout,
    caption: theme.font.caption,
    metric: theme.font.metric,
  };
  const weights: Record<TextVariant, TextStyle['fontWeight']> = {
    largeTitle: '700', title: '700', headline: '600',
    body: '400', callout: '400', caption: '400', metric: '700',
  };
  const tones = {
    primary: theme.color.textPrimary,
    secondary: theme.color.textSecondary,
    tertiary: theme.color.textTertiary,
  };

  return (
    <Text
      numberOfLines={numberOfLines}
      accessibilityRole={accessibilityRole}
      accessibilityLabel={accessibilityLabel}
      style={[
        {
          fontSize: sizes[variant],
          fontWeight: weights[variant],
          color: color ?? tones[tone],
          // Tabular figures so counters do not jitter as they change.
          fontVariant: variant === 'metric' ? ['tabular-nums'] : undefined,
        },
        style,
      ]}
    >
      {children}
    </Text>
  );
}

export function SectionHeader({
  title,
  subtitle,
  actionLabel,
  onAction,
}: {
  title: string;
  subtitle?: string | null;
  actionLabel?: string;
  onAction?: () => void;
}) {
  const theme = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: theme.spacing.s }}>
      <View style={{ flex: 1, gap: 2 }}>
        <Txt variant="headline" accessibilityRole="header">{title}</Txt>
        {subtitle ? <Txt variant="caption" tone="secondary">{subtitle}</Txt> : null}
      </View>
      {actionLabel && onAction ? (
        <Pressable onPress={onAction} hitSlop={12} accessibilityRole="button">
          <Txt variant="caption" color={theme.color.accent}>{actionLabel}</Txt>
        </Pressable>
      ) : null}
    </View>
  );
}

export function Button({
  label,
  onPress,
  token = 'blue',
  prominent = false,
  disabled = false,
  style,
}: {
  label: string;
  onPress: () => void;
  token?: PaletteToken;
  prominent?: boolean;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const theme = useTheme();
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      style={({ pressed }) => [
        {
          minHeight: HIT_SIZE,
          paddingHorizontal: theme.spacing.l,
          paddingVertical: theme.spacing.m,
          borderRadius: theme.radius.pill,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: prominent ? theme.palette[token] : theme.paletteSoft[token],
          opacity: disabled ? 0.4 : pressed ? 0.75 : 1,
        },
        style,
      ]}
    >
      <Txt variant="callout" color={prominent ? '#FFFFFF' : theme.palette[token]} style={{ fontWeight: '600' }}>
        {label}
      </Txt>
    </Pressable>
  );
}

/** A small labelled capsule. The base for project, role and area chips. */
export function Chip({
  label,
  token = 'slate',
  filled = true,
}: {
  label: string;
  token?: PaletteToken;
  filled?: boolean;
}) {
  const theme = useTheme();
  return (
    <View
      style={{
        paddingHorizontal: theme.spacing.s,
        paddingVertical: theme.spacing.xs,
        borderRadius: theme.radius.pill,
        backgroundColor: filled ? theme.paletteSoft[token] : 'transparent',
        borderWidth: filled ? 0 : 1,
        borderColor: theme.palette[token],
      }}
    >
      <Txt variant="caption" color={theme.palette[token]} numberOfLines={1} style={{ fontWeight: '600' }}>
        {label}
      </Txt>
    </View>
  );
}

/** A thin horizontal bar, used wherever a ring would be too heavy. */
export function ProgressBar({
  progress,
  token = 'blue',
  height = 6,
}: {
  progress: number;
  token?: PaletteToken;
  height?: number;
}) {
  const theme = useTheme();
  const clamped = Math.min(Math.max(progress, 0), 1);
  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityValue={{ now: Math.round(clamped * 100), min: 0, max: 100 }}
      style={{
        height,
        borderRadius: height / 2,
        backgroundColor: theme.paletteSoft[token],
        overflow: 'hidden',
      }}
    >
      <View
        style={{
          width: `${clamped * 100}%`,
          height: '100%',
          borderRadius: height / 2,
          backgroundColor: theme.palette[token],
        }}
      />
    </View>
  );
}

/**
 * Every screen has one of these. An empty screen should say what to do next,
 * not just report that there is nothing here.
 */
export function EmptyState({
  title,
  message,
  actionLabel,
  onAction,
}: {
  title: string;
  message: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  const theme = useTheme();
  return (
    <View style={{ alignItems: 'center', gap: theme.spacing.m, paddingVertical: theme.spacing.xl }}>
      <Mascot size={52} />
      <Txt variant="headline" style={{ textAlign: 'center' }}>{title}</Txt>
      <Txt variant="callout" tone="secondary" style={{ textAlign: 'center', maxWidth: 300 }}>
        {message}
      </Txt>
      {actionLabel && onAction ? <Button label={actionLabel} onPress={onAction} /> : null}
    </View>
  );
}

/**
 * A firefly: a small light that shows up when it has something worth saying.
 *
 * Drawn rather than shipped as art, so it inherits the palette and costs
 * nothing in the bundle. Deliberately abstract - no face - which keeps it from
 * tipping into cartoon territory.
 */
export function Mascot({
  size = 36,
  token = 'blue',
}: {
  size?: number;
  token?: PaletteToken;
}) {
  const theme = useTheme();
  return (
    <View
      accessible={false}
      style={{
        width: size, height: size, borderRadius: size / 2,
        alignItems: 'center', justifyContent: 'center',
        backgroundColor: theme.palette[token] + '2E',
      }}
    >
      <View
        style={{
          width: size * 0.66, height: size * 0.66, borderRadius: size / 2,
          alignItems: 'center', justifyContent: 'center',
          backgroundColor: theme.palette[token] + '52',
        }}
      >
        <View
          style={{
            width: size * 0.4, height: size * 0.4, borderRadius: size / 2,
            backgroundColor: theme.palette[token],
          }}
        />
      </View>
    </View>
  );
}

/** One line from the mascot. Short, calm, and never more than one at a time. */
export function MascotMessage({ message, token = 'blue' }: { message: string; token?: PaletteToken }) {
  const theme = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing.m }}>
      <Mascot size={32} token={token} />
      <Txt variant="callout" tone="secondary" style={{ flex: 1 }}>{message}</Txt>
    </View>
  );
}

export function Loading() {
  const theme = useTheme();
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: theme.color.background }}>
      <ActivityIndicator color={theme.color.accent} />
    </View>
  );
}

export function Divider() {
  const theme = useTheme();
  return <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: theme.color.separator }} />;
}

export function Row({
  children,
  gap,
  align = 'center',
  style,
}: {
  children: React.ReactNode;
  gap?: number;
  align?: ViewStyle['alignItems'];
  style?: StyleProp<ViewStyle>;
}) {
  const theme = useTheme();
  return (
    <View style={[{ flexDirection: 'row', alignItems: align, gap: gap ?? theme.spacing.s }, style]}>
      {children}
    </View>
  );
}

/** A labelled figure, used across the dashboards. */
export function StatTile({
  value,
  label,
  token = 'blue',
}: {
  value: string;
  label: string;
  token?: PaletteToken;
}) {
  const theme = useTheme();
  return (
    <View
      accessible
      accessibilityLabel={`${value} ${label}`}
      style={{
        flex: 1,
        padding: theme.spacing.m,
        borderRadius: theme.radius.medium,
        backgroundColor: theme.paletteSoft[token],
        gap: 2,
      }}
    >
      <Txt variant="title" style={{ fontVariant: ['tabular-nums'] }}>{value}</Txt>
      <Txt variant="caption" tone="secondary">{label}</Txt>
    </View>
  );
}
