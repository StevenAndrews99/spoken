import React from 'react';
import { View } from 'react-native';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { AppProvider, useApp } from '@/state/AppProvider';
import { Onboarding } from '@/ui/Onboarding';
import { Confetti } from '@/ui/Confetti';
import { Button, Card, Loading, Mascot, Row, Txt } from '@/ui/primitives';

export default function RootLayout() {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <AppProvider>
        <Shell />
      </AppProvider>
    </GestureHandlerRootView>
  );
}

function Shell() {
  const {
    isReady, error, theme, profile, celebration, celebrate, confettiKey, clearConfetti,
  } = useApp();

  // Never fail silently: if the database will not open, the user needs to know
  // their work is not being saved.
  if (error) {
    return (
      <View style={{ flex: 1, backgroundColor: theme.color.background, justifyContent: 'center', padding: theme.spacing.xl }}>
        <Card>
          <Txt variant="title">Spoken can&apos;t save right now</Txt>
          <Txt variant="callout" tone="secondary">
            The database wouldn&apos;t open, so nothing you enter would be kept. Restarting the app
            usually clears it.
          </Txt>
          <Txt variant="caption" tone="tertiary">{error}</Txt>
        </Card>
      </View>
    );
  }

  if (!isReady) return <Loading />;

  // Rendered directly rather than routed to, which avoids a navigation race on
  // first launch before the router has mounted.
  if (profile && !profile.hasCompletedOnboarding) return <Onboarding />;

  return (
    <View style={{ flex: 1 }}>
      <StatusBar style={theme.scheme === 'dark' ? 'light' : 'dark'} />
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: theme.color.background },
          headerTintColor: theme.color.textPrimary,
          headerShadowVisible: false,
          // Without this the label falls back to the previous route's name,
          // which is how "(tabs)" ended up on the back button.
          headerBackTitle: 'Back',
          contentStyle: { backgroundColor: theme.color.background },
        }}
      >
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="capture" options={{ presentation: 'modal', title: 'New item' }} />
      </Stack>

      {celebration ? (
        <View
          pointerEvents="box-none"
          style={{ position: 'absolute', top: 60, left: theme.spacing.l, right: theme.spacing.l }}
        >
          <Card padding={theme.spacing.m}>
            <Row gap={theme.spacing.m}>
              <Mascot size={32} token="yellow" />
              <View style={{ flex: 1 }}>
                <Txt variant="headline">{celebration.title}</Txt>
                <Txt variant="caption" tone="secondary" numberOfLines={2}>{celebration.message}</Txt>
              </View>
              {celebration.experience != null ? (
                <Txt variant="headline" color={theme.palette.yellow}>+{celebration.experience}</Txt>
              ) : null}
              <Button label="OK" onPress={() => celebrate(null)} token="slate" />
            </Row>
          </Card>
        </View>
      ) : null}

      {/* Last, so it sits above every screen and above the banner: the burst
          should read as happening to the app, not to one card. */}
      {confettiKey > 0 ? <Confetti key={confettiKey} onDone={clearConfetti} /> : null}
    </View>
  );
}
