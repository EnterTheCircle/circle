/**
 * Stylistic motion primitives — squash toggle, magnetic CTA, pill glide,
 * hold-to-confirm, expand search, skeleton handoff. Behavior stays the same;
 * only the interaction chrome changes.
 */
import React, { useEffect, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  LayoutChangeEvent,
  Platform,
  Pressable,
  StyleProp,
  StyleSheet,
  Text,
  TextInput,
  TextStyle,
  View,
  ViewStyle,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Colors, Fonts, Radii } from '@/constants/theme';

/** Thumb stretches while traveling, then squashes on landing. */
export function SquashToggle({
  value,
  onToggle,
  disabled,
}: {
  value: boolean;
  onToggle: () => void;
  disabled?: boolean;
}) {
  const travel = useRef(new Animated.Value(value ? 1 : 0)).current;
  const squash = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    Animated.parallel([
      Animated.spring(travel, {
        toValue: value ? 1 : 0,
        friction: 7,
        tension: 140,
        useNativeDriver: false,
      }),
      Animated.sequence([
        Animated.timing(squash, {
          toValue: 1.22,
          duration: 90,
          easing: Easing.out(Easing.quad),
          useNativeDriver: false,
        }),
        Animated.spring(squash, {
          toValue: 0.88,
          friction: 5,
          tension: 220,
          useNativeDriver: false,
        }),
        Animated.spring(squash, {
          toValue: 1,
          friction: 6,
          tension: 180,
          useNativeDriver: false,
        }),
      ]),
    ]).start();
  }, [value, travel, squash]);

  const thumbX = travel.interpolate({
    inputRange: [0, 1],
    outputRange: [2, 22],
  });
  const scaleX = squash;
  const scaleY = squash.interpolate({
    inputRange: [0.85, 1, 1.25],
    outputRange: [1.12, 1, 0.86],
  });

  return (
    <Pressable
      onPress={() => {
        if (!disabled) onToggle();
      }}
      disabled={disabled}
      accessibilityRole="switch"
      accessibilityState={{ checked: value, disabled: !!disabled }}
      hitSlop={6}
      style={[styles.toggleTrack, value && styles.toggleTrackOn, disabled && { opacity: 0.5 }]}
    >
      <Animated.View
        style={[
          styles.toggleThumb,
          value && styles.toggleThumbOn,
          {
            transform: [{ translateX: thumbX }, { scaleX }, { scaleY }],
          },
        ]}
      />
    </Pressable>
  );
}

/** Hold until the fill completes — replaces confirm dialogs for destructive acts. */
export function HoldToConfirm({
  label,
  holdingLabel = 'Keep holding…',
  doneLabel,
  onConfirm,
  disabled,
  durationMs = 1100,
  style,
}: {
  label: string;
  holdingLabel?: string;
  doneLabel?: string;
  onConfirm: () => void;
  disabled?: boolean;
  durationMs?: number;
  style?: StyleProp<ViewStyle>;
}) {
  const progress = useRef(new Animated.Value(0)).current;
  const [holding, setHolding] = useState(false);
  const [done, setDone] = useState(false);
  const fired = useRef(false);
  const anim = useRef<Animated.CompositeAnimation | null>(null);

  const reset = () => {
    anim.current?.stop();
    anim.current = null;
    fired.current = false;
    setHolding(false);
    Animated.timing(progress, {
      toValue: 0,
      duration: 180,
      useNativeDriver: false,
    }).start();
  };

  const startHold = () => {
    if (disabled || done) return;
    fired.current = false;
    setHolding(true);
    progress.setValue(0);
    anim.current = Animated.timing(progress, {
      toValue: 1,
      duration: durationMs,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: false,
    });
    anim.current.start(({ finished }) => {
      if (!finished || fired.current) return;
      fired.current = true;
      setDone(true);
      setHolding(false);
      onConfirm();
    });
  };

  const width = progress.interpolate({
    inputRange: [0, 1],
    outputRange: ['0%', '100%'],
  });

  return (
    <Pressable
      disabled={disabled || done}
      onPressIn={startHold}
      onPressOut={() => {
        if (!fired.current) reset();
      }}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint="Hold to confirm"
      style={[styles.holdBtn, style, (disabled || done) && { opacity: 0.55 }]}
    >
      <Animated.View style={[styles.holdFill, { width }]} />
      <Text style={styles.holdTxt}>
        {done ? doneLabel || label : holding ? holdingLabel : label}
      </Text>
    </Pressable>
  );
}

/** Button leans toward the finger inside its hit area, then springs home. */
export function MagneticButton({
  children,
  onPress,
  style,
  disabled,
  accessibilityLabel,
}: {
  children: React.ReactNode;
  onPress: () => void;
  style?: StyleProp<ViewStyle>;
  disabled?: boolean;
  accessibilityLabel?: string;
}) {
  const tx = useRef(new Animated.Value(0)).current;
  const ty = useRef(new Animated.Value(0)).current;
  const scale = useRef(new Animated.Value(1)).current;
  const box = useRef({ w: 0, h: 0 });

  const springHome = () => {
    Animated.parallel([
      Animated.spring(tx, { toValue: 0, friction: 5, tension: 160, useNativeDriver: true }),
      Animated.spring(ty, { toValue: 0, friction: 5, tension: 160, useNativeDriver: true }),
      Animated.spring(scale, { toValue: 1, friction: 5, tension: 180, useNativeDriver: true }),
    ]).start();
  };

  const pullToward = (x: number, y: number) => {
    const { w, h } = box.current;
    if (!w || !h) return;
    const dx = ((x - w / 2) / (w / 2)) * 10;
    const dy = ((y - h / 2) / (h / 2)) * 8;
    tx.setValue(Math.max(-12, Math.min(12, dx)));
    ty.setValue(Math.max(-10, Math.min(10, dy)));
    scale.setValue(1.03);
  };

  return (
    <Pressable
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      onPress={onPress}
      onPressIn={(e) => {
        pullToward(e.nativeEvent.locationX, e.nativeEvent.locationY);
      }}
      onPressOut={springHome}
      onLayout={(e: LayoutChangeEvent) => {
        box.current = {
          w: e.nativeEvent.layout.width,
          h: e.nativeEvent.layout.height,
        };
      }}
      style={({ pressed }) => [style, pressed && { opacity: 0.92 }]}
    >
      <Animated.View
        style={{
          transform: [{ translateX: tx }, { translateY: ty }, { scale }],
        }}
      >
        {children}
      </Animated.View>
    </Pressable>
  );
}

type PillItem<T extends string> = {
  key: T;
  label: string;
  count?: number;
};

/** Sliding selection pill that glides between tabs with a soft stretch. */
export function PillGlide<T extends string>({
  items,
  value,
  onChange,
  onSettle,
  style,
}: {
  items: PillItem<T>[];
  value: T;
  onChange: (next: T) => void;
  /** Fires once the thumb lands, so heavy content can swap in without stalling the glide. */
  onSettle?: (next: T) => void;
  style?: StyleProp<ViewStyle>;
}) {
  const [widths, setWidths] = useState<number[]>(() => items.map(() => 0));
  const x = useRef(new Animated.Value(0)).current;
  const w = useRef(new Animated.Value(0)).current;
  const stretch = useRef(new Animated.Value(1)).current;
  const measured = useRef(false);
  const index = Math.max(
    0,
    items.findIndex((item) => item.key === value)
  );

  const leftFor = (idx: number) => {
    let left = 0;
    for (let i = 0; i < idx; i++) left += widths[i] || 0;
    return left;
  };

  useEffect(() => {
    const width = widths[index] || 0;
    const left = leftFor(index);
    if (!width) return;
    const key = items[index]?.key;
    if (!measured.current) {
      measured.current = true;
      x.setValue(left);
      w.setValue(width);
      if (key) onSettle?.(key);
      return;
    }
    const glide = { duration: 260, easing: Easing.out(Easing.cubic), useNativeDriver: false };
    Animated.parallel([
      Animated.timing(x, { toValue: left, ...glide }),
      Animated.timing(w, { toValue: width, ...glide }),
    ]).start(({ finished }) => {
      if (finished && key) onSettle?.(key);
    });
    Animated.sequence([
      Animated.timing(stretch, { toValue: 1.08, duration: 90, useNativeDriver: false }),
      Animated.timing(stretch, {
        toValue: 1,
        duration: 170,
        easing: Easing.out(Easing.quad),
        useNativeDriver: false,
      }),
    ]).start();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [index, widths.join('|')]);

  const scaleY = stretch.interpolate({
    inputRange: [1, 1.2],
    outputRange: [1, 0.9],
  });

  return (
    <View style={[styles.pillTrack, style]}>
      <Animated.View
        pointerEvents="none"
        style={[
          styles.pillThumb,
          {
            width: w,
            transform: [{ translateX: x }, { scaleX: stretch }, { scaleY }],
          },
        ]}
      />
      {items.map((item, i) => {
        const active = item.key === value;
        return (
          <Pressable
            key={item.key}
            onPress={() => onChange(item.key)}
            onLayout={(e) => {
              const next = e.nativeEvent.layout.width;
              setWidths((prev) => {
                if (prev[i] === next) return prev;
                const copy = [...prev];
                copy[i] = next;
                return copy;
              });
            }}
            style={styles.pillItem}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
          >
            <Text style={[styles.pillTxt, active && styles.pillTxtActive]} numberOfLines={1}>
              {item.label}
            </Text>
            {item.count && item.count > 0 ? (
              <View style={[styles.pillCount, active && styles.pillCountActive]}>
                <Text style={[styles.pillCountTxt, active && styles.pillCountTxtActive]}>
                  {item.count > 9 ? '9+' : String(item.count)}
                </Text>
              </View>
            ) : null}
          </Pressable>
        );
      })}
    </View>
  );
}

/** Search control that opens from a lens into a full field. */
export function ExpandSearch({
  value,
  onChangeText,
  placeholder = 'Search',
  maxLength = 40,
}: {
  value: string;
  onChangeText: (t: string) => void;
  placeholder?: string;
  maxLength?: number;
}) {
  const [open, setOpen] = useState(!!value);
  const width = useRef(new Animated.Value(value ? 1 : 0)).current;

  useEffect(() => {
    if (value && !open) setOpen(true);
  }, [value, open]);

  useEffect(() => {
    Animated.spring(width, {
      toValue: open ? 1 : 0,
      friction: 7,
      tension: 120,
      useNativeDriver: false,
    }).start();
  }, [open, width]);

  const flex = width.interpolate({
    inputRange: [0, 1],
    outputRange: [0.0001, 1],
  });
  const pad = width.interpolate({
    inputRange: [0, 1],
    outputRange: [0, 12],
  });
  const opacity = width;

  return (
    <View style={styles.searchRow}>
      <Pressable
        onPress={() => setOpen(true)}
        style={[styles.searchLens, open && styles.searchLensOpen]}
        accessibilityRole="button"
        accessibilityLabel="Search"
      >
        <Ionicons name="search" size={18} color={open ? Colors.accent : Colors.textMuted} />
      </Pressable>
      <Animated.View style={[styles.searchFieldWrap, { flex, paddingHorizontal: pad, opacity }]}>
        {open ? (
          <TextInput
            value={value}
            onChangeText={onChangeText}
            placeholder={placeholder}
            placeholderTextColor={Colors.textMuted}
            style={styles.searchInput}
            returnKeyType="search"
            maxLength={maxLength}
            autoCorrect={false}
            autoCapitalize="words"
            autoFocus
            onBlur={() => {
              if (!value.trim()) setOpen(false);
            }}
          />
        ) : null}
      </Animated.View>
      {open && value ? (
        <Pressable
          onPress={() => onChangeText('')}
          hitSlop={10}
          accessibilityLabel="Clear search"
          style={styles.searchClear}
        >
          <Ionicons name="close-circle" size={18} color={Colors.textMuted} />
        </Pressable>
      ) : null}
    </View>
  );
}

/**
 * Lead CTA: brief skeleton shimmer in the same geometry, then hand off to the action.
 * Keeps layout stable — stylistic loading handoff only.
 */
export function SkeletonHandoffButton({
  title,
  onPress,
  variant = 'primary',
  disabled,
  style,
  textStyle,
  compact,
}: {
  title: string;
  onPress: () => void;
  variant?: 'primary' | 'outline' | 'ghost' | 'danger' | 'secondary';
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
  textStyle?: StyleProp<TextStyle>;
  compact?: boolean;
}) {
  const [busy, setBusy] = useState(false);
  const shimmer = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!busy) return;
    const loop = Animated.loop(
      Animated.timing(shimmer, {
        toValue: 1,
        duration: 700,
        easing: Easing.inOut(Easing.quad),
        useNativeDriver: true,
      })
    );
    loop.start();
    return () => loop.stop();
  }, [busy, shimmer]);

  const bg =
    variant === 'primary'
      ? Colors.accent
      : variant === 'danger'
        ? 'rgba(201,123,123,0.14)'
        : 'transparent';
  const color =
    variant === 'primary'
      ? Colors.bg
      : variant === 'danger'
        ? Colors.danger
        : Colors.accent;
  const border =
    variant === 'primary'
      ? Colors.accent
      : variant === 'danger'
        ? 'rgba(201,123,123,0.4)'
        : Colors.accent;

  const run = () => {
    if (disabled || busy) return;
    setBusy(true);
    shimmer.setValue(0);
    setTimeout(() => {
      setBusy(false);
      onPress();
    }, 320);
  };

  const shineX = shimmer.interpolate({
    inputRange: [0, 1],
    outputRange: [-40, 120],
  });

  return (
    <Pressable
      disabled={disabled || busy}
      onPress={run}
      accessibilityRole="button"
      style={({ pressed }) => [
        styles.handoffBtn,
        compact && styles.handoffCompact,
        { backgroundColor: bg, borderColor: border, opacity: pressed || disabled ? 0.72 : 1 },
        style,
      ]}
    >
      {busy ? (
        <View style={styles.handoffSkeleton}>
          <View style={styles.handoffBone} />
          <Animated.View
            style={[
              styles.handoffShine,
              { transform: [{ translateX: shineX }, { rotate: '12deg' }] },
            ]}
          />
        </View>
      ) : (
        <Text style={[styles.handoffTxt, { color }, textStyle]} numberOfLines={1}>
          {title}
        </Text>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  toggleTrack: {
    width: 48,
    height: 28,
    borderRadius: 14,
    backgroundColor: Colors.bgElevated,
    borderWidth: 1,
    borderColor: Colors.borderStrong,
    justifyContent: 'center',
  },
  toggleTrackOn: {
    backgroundColor: Colors.accentSoft,
    borderColor: Colors.accent,
  },
  toggleThumb: {
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: Colors.textMuted,
  },
  toggleThumbOn: {
    backgroundColor: Colors.accent,
  },
  holdBtn: {
    minHeight: 46,
    borderRadius: Radii.full,
    borderWidth: 1.5,
    borderColor: 'rgba(201,123,123,0.45)',
    backgroundColor: 'rgba(201,123,123,0.12)',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    paddingHorizontal: 18,
  },
  holdFill: {
    position: 'absolute',
    top: 0,
    left: 0,
    bottom: 0,
    backgroundColor: 'rgba(201,123,123,0.35)',
  },
  holdTxt: {
    color: Colors.danger,
    fontFamily: Fonts.sansSemi,
    fontSize: 15,
    letterSpacing: 0,
    zIndex: 1,
  },
  pillTrack: {
    flexDirection: 'row',
    backgroundColor: 'rgba(22,20,18,0.92)',
    borderRadius: Radii.full,
    borderWidth: 1,
    borderColor: 'rgba(214, 180, 119, 0.22)',
    padding: 4,
    marginBottom: 16,
    overflow: 'hidden',
  },
  pillThumb: {
    position: 'absolute',
    top: 4,
    bottom: 4,
    left: 4,
    borderRadius: Radii.full,
    backgroundColor: Colors.accent,
  },
  pillItem: {
    flex: 1,
    minWidth: 0,
    paddingVertical: 9,
    paddingHorizontal: 6,
    borderRadius: Radii.full,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: 6,
    zIndex: 1,
  },
  pillTxt: {
    color: Colors.textSecondary,
    fontFamily: Fonts.sansSemi,
    fontSize: 13,
    letterSpacing: 0,
  },
  pillTxtActive: { color: Colors.bg },
  pillCount: {
    minWidth: 18,
    height: 18,
    paddingHorizontal: 5,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(214, 180, 119, 0.18)',
  },
  pillCountActive: { backgroundColor: 'rgba(11, 11, 11, 0.16)' },
  pillCountTxt: {
    color: Colors.accent,
    fontFamily: Fonts.sansSemi,
    fontSize: 11,
  },
  pillCountTxtActive: { color: Colors.bg },
  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 48,
    marginBottom: 8,
    gap: 8,
  },
  searchLens: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Colors.bgElevated,
    borderWidth: 1,
    borderColor: Colors.borderStrong,
  },
  searchLensOpen: {
    borderColor: 'rgba(214,180,119,0.45)',
    backgroundColor: 'rgba(214,180,119,0.1)',
  },
  searchFieldWrap: {
    height: 48,
    borderRadius: Radii.full,
    backgroundColor: Colors.bgElevated,
    borderWidth: 1,
    borderColor: Colors.borderStrong,
    justifyContent: 'center',
    overflow: 'hidden',
  },
  searchInput: {
    color: Colors.text,
    fontFamily: Fonts.sans,
    fontSize: 16,
    lineHeight: 22,
    letterSpacing: 0,
    paddingVertical: Platform.OS === 'ios' ? 12 : 10,
  },
  searchClear: {
    width: 32,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  handoffBtn: {
    paddingVertical: 13,
    paddingHorizontal: 18,
    borderRadius: Radii.full,
    alignItems: 'center',
    borderWidth: 1.5,
    minHeight: 46,
    justifyContent: 'center',
    overflow: 'hidden',
  },
  handoffCompact: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    minHeight: 34,
  },
  handoffTxt: {
    fontFamily: Fonts.sansSemi,
    fontSize: 15,
    lineHeight: 20,
    letterSpacing: 0,
  },
  handoffSkeleton: {
    width: '72%',
    height: 14,
    borderRadius: 7,
    backgroundColor: 'rgba(11,11,11,0.18)',
    overflow: 'hidden',
  },
  handoffBone: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: 'rgba(11,11,11,0.22)',
  },
  handoffShine: {
    position: 'absolute',
    top: -8,
    bottom: -8,
    width: 28,
    backgroundColor: 'rgba(255,255,255,0.35)',
  },
});
