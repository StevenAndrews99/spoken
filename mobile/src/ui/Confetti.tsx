import React, { useEffect, useMemo, useRef } from 'react';
import { Animated, Dimensions, Easing, View } from 'react-native';
import { useReduceMotion } from './motion';
import { useTheme } from '@/state/AppProvider';
import { ASSIGNABLE_TOKENS } from '@/design/theme';

const PIECES = 44;
const FALL_MS = 2000;

interface Piece {
  /** 0...1 across the screen. */
  x: number;
  drift: number;
  delay: number;
  duration: number;
  size: number;
  spins: number;
  isRound: boolean;
  tokenIndex: number;
}

/**
 * A short burst of paper.
 *
 * Fires when something is finished, and never for anything else - confetti
 * that shows up for routine events stops meaning anything by Wednesday. It is
 * `pointerEvents="none"` throughout, so it cannot swallow a tap from whatever
 * the user does next, and it removes itself when the last piece lands.
 */
export function Confetti({ onDone }: { onDone?: () => void }) {
  const theme = useTheme();
  const reduceMotion = useReduceMotion();
  const progress = useRef(new Animated.Value(0)).current;
  const { width, height } = Dimensions.get('window');

  // Fixed for the life of this burst: re-rolling on a re-render would make the
  // pieces jump mid-fall.
  const pieces = useMemo<Piece[]>(
    () =>
      Array.from({ length: PIECES }, () => ({
        x: Math.random(),
        drift: (Math.random() - 0.5) * 160,
        delay: Math.random() * 0.35,
        duration: 0.55 + Math.random() * 0.45,
        size: 7 + Math.random() * 7,
        spins: 1 + Math.random() * 3,
        isRound: Math.random() < 0.3,
        tokenIndex: Math.floor(Math.random() * ASSIGNABLE_TOKENS.length),
      })),
    [],
  );

  useEffect(() => {
    if (reduceMotion) {
      onDone?.();
      return;
    }

    const animation = Animated.timing(progress, {
      toValue: 1,
      duration: FALL_MS,
      easing: Easing.linear,
      useNativeDriver: true,
    });
    animation.start(({ finished }) => {
      if (finished) onDone?.();
    });

    return () => animation.stop();
  }, [progress, reduceMotion, onDone]);

  if (reduceMotion) return null;

  return (
    <View
      pointerEvents="none"
      style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, overflow: 'hidden' }}
    >
      {pieces.map((piece, index) => {
        // Each piece runs on its own slice of the shared clock, which keeps
        // this to one driver rather than forty-four.
        const start = piece.delay;
        const end = Math.min(1, piece.delay + piece.duration);

        const fall = progress.interpolate({
          inputRange: [0, start, end, 1],
          outputRange: [0, 0, height + 60, height + 60],
          extrapolate: 'clamp',
        });
        const sway = progress.interpolate({
          inputRange: [0, start, end, 1],
          outputRange: [0, 0, piece.drift, piece.drift],
          extrapolate: 'clamp',
        });
        const spin = progress.interpolate({
          inputRange: [0, start, end, 1],
          outputRange: ['0deg', '0deg', `${piece.spins * 360}deg`, `${piece.spins * 360}deg`],
          extrapolate: 'clamp',
        });
        // Held solid most of the way, then gone before it reaches the bottom
        // edge, so nothing appears to pile up off-screen.
        const opacity = progress.interpolate({
          inputRange: [0, start, start + 0.01, end - 0.15, end, 1],
          outputRange: [0, 0, 1, 1, 0, 0],
          extrapolate: 'clamp',
        });

        return (
          <Animated.View
            key={index}
            style={{
              position: 'absolute',
              top: -40,
              left: piece.x * width,
              width: piece.size,
              height: piece.isRound ? piece.size : piece.size * 1.6,
              borderRadius: piece.isRound ? piece.size / 2 : 2,
              backgroundColor: theme.palette[ASSIGNABLE_TOKENS[piece.tokenIndex]],
              opacity,
              transform: [{ translateY: fall }, { translateX: sway }, { rotate: spin }],
            }}
          />
        );
      })}
    </View>
  );
}
