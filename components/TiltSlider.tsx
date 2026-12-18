import React, { useEffect, useRef, useState } from 'react';
import { Animated, PanResponder, StyleSheet, Text, View } from 'react-native';
import { Colors, Fonts } from '@/constants/theme';
import { hapticLight } from '@/lib/feedback';

const THUMB = 30;

/**
 * Stepped slider whose thumb leans with drag velocity and settles upright on release.
 */
export function TiltSlider({
  value,
  min = 1,
  max = 5,
  onChange,
  disabled,
  accessibilityLabel,
}: {
  value: number;
  min?: number;
  max?: number;
  onChange: (next: number) => void;
  disabled?: boolean;
  accessibilityLabel?: string;
}) {
  const [trackW, setTrackW] = useState(0);
  const steps = max - min;
  const [x] = useState(() => new Animated.Value(0));
  const [tilt] = useState(() => new Animated.Value(0));
  const [lift] = useState(() => new Animated.Value(1));

  // Responder reads live values through refs so it never goes stale.
  const usable = Math.max(1, trackW - THUMB);
  const geo = useRef({ usable, steps, min, max, disabled: !!disabled, onChange });
  const live = useRef(value);
  const startX = useRef(0);

  useEffect(() => {
    geo.current = { usable, steps, min, max, disabled: !!disabled, onChange };
  });

  useEffect(() => {
    live.current = value;
    if (!trackW) return;
    Animated.spring(x, {
      toValue: ((value - min) / steps) * Math.max(1, trackW - THUMB),
      friction: 7,
      tension: 120,
      useNativeDriver: true,
    }).start();
  }, [value, trackW, min, steps, x]);

  // Built once; handlers read geometry through refs at gesture time, not during render.
  // eslint-disable-next-line react-hooks/refs
  const [responder] = useState(() => {
    const valueFor = (px: number) => {
      const g = geo.current;
      return Math.min(g.max, Math.max(g.min, Math.round((px / g.usable) * g.steps) + g.min));
    };
    const emit = (px: number) => {
      const v = valueFor(px);
      if (v !== live.current) {
        live.current = v;
        hapticLight();
        geo.current.onChange(v);
      }
    };
    const settle = () => {
      Animated.parallel([
        Animated.spring(x, {
          toValue: ((live.current - geo.current.min) / geo.current.steps) * geo.current.usable,
          friction: 7,
          tension: 120,
          useNativeDriver: true,
        }),
        Animated.spring(tilt, { toValue: 0, friction: 4, tension: 90, useNativeDriver: true }),
        Animated.spring(lift, { toValue: 1, friction: 5, tension: 140, useNativeDriver: true }),
      ]).start();
    };
    return PanResponder.create({
      onStartShouldSetPanResponder: () => !geo.current.disabled,
      onMoveShouldSetPanResponder: () => !geo.current.disabled,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: (e) => {
        const g = geo.current;
        startX.current = Math.min(g.usable, Math.max(0, e.nativeEvent.locationX - THUMB / 2));
        x.setValue(startX.current);
        Animated.spring(lift, { toValue: 1.14, friction: 5, useNativeDriver: true }).start();
        emit(startX.current);
      },
      onPanResponderMove: (_e, gs) => {
        const px = Math.min(geo.current.usable, Math.max(0, startX.current + gs.dx));
        x.setValue(px);
        tilt.setValue(Math.max(-1, Math.min(1, gs.vx * 1.4)));
        emit(px);
      },
      onPanResponderRelease: settle,
      onPanResponderTerminate: settle,
    });
  });

  const rotate = tilt.interpolate({ inputRange: [-1, 1], outputRange: ['-22deg', '22deg'] });
  const fillScale = x.interpolate({
    inputRange: [0, usable],
    outputRange: [0, 1],
    extrapolate: 'clamp',
  });

  return (
    <View
      style={[styles.wrap, disabled && { opacity: 0.5 }]}
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel={accessibilityLabel}
      accessibilityValue={{ min, max, now: value }}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={(e) => {
        if (e.nativeEvent.actionName === 'increment' && value < max) onChange(value + 1);
        if (e.nativeEvent.actionName === 'decrement' && value > min) onChange(value - 1);
      }}
    >
      <View
        style={styles.hit}
        onLayout={(e) => setTrackW(e.nativeEvent.layout.width)}
        {...responder.panHandlers}
      >
        <View style={styles.track} pointerEvents="none">
          <Animated.View
            style={[
              styles.fill,
              {
                width: usable,
                transform: [
                  { translateX: -usable / 2 },
                  { scaleX: fillScale },
                  { translateX: usable / 2 },
                ],
              },
            ]}
          />
        </View>
        <View style={styles.ticks} pointerEvents="none">
          {Array.from({ length: steps + 1 }, (_, i) => (
            <View key={i} style={[styles.tick, i + min <= value && styles.tickOn]} />
          ))}
        </View>
        <Animated.View
          pointerEvents="none"
          style={[styles.thumb, { transform: [{ translateX: x }, { rotate }, { scale: lift }] }]}
        >
          <Text style={styles.thumbTxt}>{value}</Text>
        </Animated.View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { width: '100%' },
  hit: {
    height: 44,
    justifyContent: 'center',
  },
  track: {
    position: 'absolute',
    left: THUMB / 2,
    right: THUMB / 2,
    height: 4,
    borderRadius: 2,
    backgroundColor: 'rgba(244,240,232,0.1)',
    overflow: 'hidden',
  },
  fill: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
    backgroundColor: Colors.accent,
  },
  ticks: {
    position: 'absolute',
    left: THUMB / 2 - 3,
    right: THUMB / 2 - 3,
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  tick: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: 'rgba(244,240,232,0.18)',
  },
  tickOn: { backgroundColor: Colors.accent },
  thumb: {
    position: 'absolute',
    left: 0,
    width: THUMB,
    height: THUMB,
    borderRadius: THUMB / 2,
    backgroundColor: Colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: Colors.accent,
    shadowOpacity: 0.5,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 0 },
    elevation: 4,
  },
  thumbTxt: {
    color: Colors.bg,
    fontFamily: Fonts.sansSemi,
    fontSize: 13,
  },
});
