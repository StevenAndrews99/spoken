import React from 'react';
import { Tabs } from 'expo-router';
import type { ColorValue } from 'react-native';
import { Txt } from '@/ui/primitives';
import { useTheme } from '@/state/AppProvider';

/**
 * The five destinations.
 *
 * Chosen over a Today/Calendar/Projects/Progress/Inbox layout. Capture has to
 * be instant from anywhere, which a button does better than a tab; once that is
 * solved, the Inbox is somewhere you *process* now and then, which belongs with
 * the other planning rituals. And a full calendar tab is a lot of ground for
 * something most people glance at. That frees a slot for Progress, which is
 * where the product's whole argument gets made.
 */
const TABS = [
  { name: 'index', title: 'Today', glyph: '◉' },
  { name: 'plan', title: 'Plan', glyph: '◔' },
  { name: 'projects', title: 'Projects', glyph: '▤' },
  { name: 'progress', title: 'Progress', glyph: '▚' },
  { name: 'more', title: 'More', glyph: '⋯' },
] as const;

export default function TabsLayout() {
  const theme = useTheme();

  return (
    <Tabs
      screenOptions={{
        headerStyle: { backgroundColor: theme.color.background },
        headerTintColor: theme.color.textPrimary,
        headerShadowVisible: false,
        tabBarActiveTintColor: theme.color.accent,
        tabBarInactiveTintColor: theme.color.textTertiary,
        tabBarStyle: {
          backgroundColor: theme.color.surface,
          borderTopColor: theme.color.separator,
        },
        sceneStyle: { backgroundColor: theme.color.background },
      }}
    >
      {TABS.map((tab) => (
        <Tabs.Screen
          key={tab.name}
          name={tab.name}
          options={{
            title: tab.title,
            tabBarIcon: ({ color }: { color: ColorValue }) => (
              <Txt variant="callout" color={String(color)}>{tab.glyph}</Txt>
            ),
          }}
        />
      ))}
    </Tabs>
  );
}
