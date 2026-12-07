import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { Colors, Fonts } from '@/constants/theme';

type LogoProps = {
  size?: number;
  compact?: boolean;
  markOnly?: boolean;
  /** Centered stack: arcs above wordmark — homepage header */
  stacked?: boolean;
};

/** Two interlocking arcs — circle of people. Cream + muted gold on dark. */
export function CircleMark({ size = 28 }: { size?: number }) {
  const stroke = Math.max(1.6, size * 0.07);
  return (
    <Svg width={size} height={size} viewBox="0 0 48 48" accessibilityLabel="Circle">
      <Path
        d="M30.5 10.2 C18.2 10.2 9.5 18.8 9.5 28.5 C9.5 36.2 14.8 41.8 22.2 43.2"
        fill="none"
        stroke={Colors.text}
        strokeWidth={stroke}
        strokeLinecap="round"
      />
      <Path
        d="M17.5 37.8 C29.8 37.8 38.5 29.2 38.5 19.5 C38.5 11.8 33.2 6.2 25.8 4.8"
        fill="none"
        stroke={Colors.accent}
        strokeWidth={stroke}
        strokeLinecap="round"
      />
    </Svg>
  );
}

/** Brand mark + soft CIRCLE wordmark (Inter, light tracking). */
export function Logo({
  size = 28,
  compact = false,
  markOnly = false,
  stacked = false,
}: LogoProps) {
  const word = (
    <Text style={[styles.word, compact && styles.wordCompact, stacked && styles.wordStacked]}>
      Circle
    </Text>
  );

  if (markOnly) {
    return <CircleMark size={size} />;
  }

  if (stacked) {
    return (
      <View style={styles.stack}>
        <CircleMark size={size} />
        {word}
      </View>
    );
  }

  return (
    <View style={styles.row}>
      <CircleMark size={size} />
      {word}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  stack: { alignItems: 'center', gap: 6 },
  word: {
    color: Colors.textSecondary,
    fontFamily: Fonts.wordmark,
    fontSize: 16,
    letterSpacing: 0.4,
    fontWeight: '500',
  },
  wordCompact: {
    fontFamily: Fonts.wordmark,
    fontSize: 14,
    letterSpacing: 0.3,
  },
  wordStacked: {
    fontFamily: Fonts.wordmark,
    fontSize: 15,
    letterSpacing: 0.4,
    color: Colors.textMuted,
  },
});
