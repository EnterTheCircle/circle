import React, { useRef } from 'react';
import { Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import Swipeable, {
  SwipeDirection,
  type SwipeableMethods,
} from 'react-native-gesture-handler/ReanimatedSwipeable';
import { Colors, Fonts, Radii } from '@/constants/theme';

export type SwipeAction = {
  label: string;
  onPress: () => void;
  tone?: 'accent' | 'danger' | 'muted';
  /** If set, swipe-open auto-fires (like Clear on Updates). */
  auto?: boolean;
};

/**
 * Shared swipe shell — right swipe reveals left action(s), left swipe reveals right.
 * Matches Updates clear pattern via ReanimatedSwipeable.
 */
export function SwipeActionRow({
  children,
  left,
  right,
  leftNode,
  rightNode,
  style,
}: {
  children: React.ReactNode;
  left?: SwipeAction | null;
  right?: SwipeAction | null;
  /** Custom panel (e.g. hold-to-remove) instead of a simple button. */
  leftNode?: React.ReactNode;
  rightNode?: React.ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  const swipeRef = useRef<SwipeableMethods | null>(null);

  const close = () => swipeRef.current?.close();

  const run = (action?: SwipeAction | null) => {
    if (!action) return;
    close();
    action.onPress();
  };

  return (
    <Swipeable
      ref={swipeRef}
      containerStyle={style}
      overshootLeft={false}
      overshootRight={false}
      friction={2}
      leftThreshold={48}
      rightThreshold={48}
      onSwipeableOpen={(dir) => {
        if (dir === SwipeDirection.LEFT && left?.auto) {
          run(left);
          return;
        }
        if (dir === SwipeDirection.RIGHT && right?.auto) {
          run(right);
        }
      }}
      renderLeftActions={
        leftNode
          ? () => <View style={[styles.action, styles.actionLeft]}>{leftNode}</View>
          : left
            ? () => (
                <Pressable
                  onPress={() => run(left)}
                  style={[styles.action, styles.actionLeft, toneStyle(left.tone)]}
                >
                  <Text style={[styles.actionTxt, toneTxt(left.tone)]}>{left.label}</Text>
                </Pressable>
              )
            : undefined
      }
      renderRightActions={
        rightNode
          ? () => <View style={[styles.action, styles.actionRight]}>{rightNode}</View>
          : right
            ? () => (
                <Pressable
                  onPress={() => run(right)}
                  style={[styles.action, styles.actionRight, toneStyle(right.tone)]}
                >
                  <Text style={[styles.actionTxt, toneTxt(right.tone)]}>{right.label}</Text>
                </Pressable>
              )
            : undefined
      }
    >
      <View>{children}</View>
    </Swipeable>
  );
}

function toneStyle(tone?: SwipeAction['tone']) {
  if (tone === 'danger') return styles.toneDanger;
  if (tone === 'muted') return styles.toneMuted;
  return styles.toneAccent;
}

function toneTxt(tone?: SwipeAction['tone']) {
  if (tone === 'danger') return styles.txtDanger;
  if (tone === 'muted') return styles.txtMuted;
  return styles.txtAccent;
}

const styles = StyleSheet.create({
  action: {
    justifyContent: 'center',
    paddingHorizontal: 18,
    minWidth: 96,
    marginBottom: 10,
  },
  actionLeft: {
    borderTopLeftRadius: Radii.lg,
    borderBottomLeftRadius: Radii.lg,
  },
  actionRight: {
    borderTopRightRadius: Radii.lg,
    borderBottomRightRadius: Radii.lg,
    alignItems: 'flex-end',
  },
  toneAccent: { backgroundColor: 'rgba(214, 180, 119, 0.22)' },
  toneDanger: { backgroundColor: 'rgba(201, 123, 123, 0.28)' },
  toneMuted: { backgroundColor: 'rgba(244, 240, 232, 0.08)' },
  actionTxt: {
    fontFamily: Fonts.sansSemi,
    fontSize: 13,
  },
  txtAccent: { color: Colors.accent },
  txtDanger: { color: Colors.danger },
  txtMuted: { color: Colors.textSecondary },
});
