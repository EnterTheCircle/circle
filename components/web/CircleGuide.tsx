import React, { useEffect, useState } from 'react';
import { Animated, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { Colors, Fonts, Radii } from '@/constants/theme';

const NATIVE = Platform.OS !== 'web';

/**
 * Question-mark walkthrough — real Surya path, not mock seeds.
 * Discover → Surya’s orbit → pick someone in reach → ask him to introduce.
 */
export const TOUR_STEPS = [
  {
    id: 'discover' as const,
    route: '/discover',
    tab: 'discover' as const,
    focus: 'none' as const,
    kicker: 'Discover',
    title: 'Start in Discover',
    body: 'People already in reach show up here — friends of friends through people like Surya in your Circle.',
    visual: 'search' as const,
  },
  {
    id: 'surya' as const,
    route: '/',
    tab: 'circle' as const,
    focus: 'surya' as const,
    kicker: 'Surya',
    title: 'Surya is in your Circle',
    body: 'Open his orbit. Everyone linked to Surya becomes reachable for an introduction — without auto-adding anyone.',
    visual: 'orbit' as const,
  },
  {
    id: 'pick' as const,
    route: '/',
    tab: 'circle' as const,
    focus: 'surya' as const,
    kicker: 'Pick',
    title: 'Choose someone in his orbit',
    body: 'Tap a Direct contact of Surya’s. That’s who you’ll ask him to introduce you to.',
    visual: 'path' as const,
  },
  {
    id: 'ask' as const,
    route: '/',
    tab: 'circle' as const,
    focus: 'surya' as const,
    kicker: 'Ask',
    title: 'Ask Surya to introduce',
    body: 'Ask sends a request to Surya. It never adds them to your Circle — that only happens when both of you confirm.',
    visual: 'path' as const,
  },
];

const STEPS = TOUR_STEPS;

function StepVisual({ kind }: { kind: (typeof TOUR_STEPS)[number]['visual'] }) {
  if (kind === 'search') {
    return (
      <View style={styles.vizSearch}>
        <Text style={styles.vizSearchTxt}>Name, place, or profession</Text>
      </View>
    );
  }
  if (kind === 'path') {
    return (
      <View style={styles.vizRow}>
        <View style={styles.vizDot} />
        <View style={styles.vizLine} />
        <View style={[styles.vizDot, styles.vizDotMid]} />
        <View style={styles.vizLine} />
        <View style={styles.vizDot} />
      </View>
    );
  }
  return (
    <View style={styles.viz}>
      <View style={[styles.vizRing, { width: 52, height: 52 }]} />
      <View style={[styles.vizRing, { width: 36, height: 36, borderColor: 'rgba(245,236,220,0.35)' }]} />
      <View style={styles.vizCore} />
    </View>
  );
}

export function WelcomeOverlay({
  name,
  onTour,
  onSkip,
}: {
  name: string;
  onTour: () => void;
  onSkip: () => void;
}) {
  const [fade] = useState(() => new Animated.Value(0));
  const [rise] = useState(() => new Animated.Value(18));
  const [ring] = useState(() => new Animated.Value(0));

  useEffect(() => {
    Animated.parallel([
      Animated.timing(fade, { toValue: 1, duration: 420, useNativeDriver: NATIVE }),
      Animated.timing(rise, { toValue: 0, duration: 480, useNativeDriver: NATIVE }),
    ]).start();
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(ring, { toValue: 1, duration: 2200, useNativeDriver: NATIVE }),
        Animated.timing(ring, { toValue: 0, duration: 2200, useNativeDriver: NATIVE }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [fade, rise, ring]);

  const ringScale = ring.interpolate({ inputRange: [0, 1], outputRange: [0.92, 1.08] });
  const ringOpacity = ring.interpolate({ inputRange: [0, 1], outputRange: [0.35, 0.85] });

  return (
    <View style={styles.welcomeLayer} pointerEvents="box-none">
      <View style={styles.welcomeDim} pointerEvents="none" />
      <Animated.View
        style={[styles.welcomeCard, { opacity: fade, transform: [{ translateY: rise }] }]}
      >
        <View style={styles.orbitWrap}>
          <Animated.View
            style={[styles.ring, styles.ringOuter, { opacity: ringOpacity, transform: [{ scale: ringScale }] }]}
          />
          <Animated.View style={[styles.ring, styles.ringInner, { opacity: ringOpacity }]} />
          <View style={styles.core} />
        </View>
        <Text style={styles.eyebrow}>Welcome</Text>
        <Text style={styles.name}>{name}</Text>
        <Text style={styles.lead}>Three ways people join your world</Text>
        <View style={styles.welcomeWays}>
          <View style={styles.welcomeWay}>
            <Text style={styles.welcomeWayTitle}>Known</Text>
            <Text style={styles.welcomeWayBody}>Both add → Circle</Text>
          </View>
          <View style={styles.welcomeWay}>
            <Text style={styles.welcomeWayTitle}>Circle</Text>
            <Text style={styles.welcomeWayBody}>QR · phrase in person</Text>
          </View>
          <View style={styles.welcomeWay}>
            <Text style={styles.welcomeWayTitle}>Pulse</Text>
            <Text style={styles.welcomeWayBody}>Message without intro</Text>
          </View>
        </View>
        <Pressable
          style={({ pressed }) => [styles.primary, pressed && { opacity: 0.88 }]}
          onPress={onSkip}
          accessibilityRole="button"
        >
          <Text style={styles.primaryTxt}>Got it</Text>
        </Pressable>
        <Pressable style={styles.ghost} onPress={onTour} hitSlop={10}>
          <Text style={styles.ghostTxt}>See the orbit tips</Text>
        </Pressable>
      </Animated.View>
    </View>
  );
}

export function TourOverlay({
  step,
  onNext,
  onBack,
  onClose,
}: {
  step: number;
  onNext: () => void;
  onBack: () => void;
  onClose: () => void;
}) {
  const item = STEPS[step] || STEPS[0];
  const last = step >= STEPS.length - 1;
  const [fade] = useState(() => new Animated.Value(0));

  useEffect(() => {
    fade.setValue(0);
    Animated.timing(fade, { toValue: 1, duration: 220, useNativeDriver: NATIVE }).start();
  }, [step, fade]);

  return (
    <View pointerEvents="box-none">
      <Animated.View style={[styles.tourCard, { opacity: fade }]}>
        <View style={styles.tourTop}>
          <View style={styles.tabPill}>
            <Text style={styles.tabPillTxt}>{item.kicker}</Text>
          </View>
          <Text style={styles.stepCount}>
            {step + 1} / {STEPS.length}
          </Text>
          <Pressable onPress={onClose} hitSlop={10} accessibilityRole="button">
            <Text style={styles.skip}>Skip</Text>
          </Pressable>
        </View>

        <StepVisual kind={item.visual} />

        <Text style={styles.tourTitle}>{item.title}</Text>
        <Text style={styles.tourBody}>{item.body}</Text>
        <View style={styles.dots}>
          {STEPS.map((_, i) => (
            <View key={i} style={[styles.dot, i === step && styles.dotOn]} />
          ))}
        </View>

        <View style={styles.tourActions}>
          {step > 0 ? (
            <Pressable style={styles.backBtn} onPress={onBack} accessibilityRole="button">
              <Text style={styles.backTxt}>Back</Text>
            </Pressable>
          ) : (
            <View style={styles.backSpacer} />
          )}
          <Pressable
            style={({ pressed }) => [styles.primary, styles.nextBtn, pressed && { opacity: 0.88 }]}
            onPress={last ? onClose : onNext}
            accessibilityRole="button"
          >
            <Text style={styles.primaryTxt}>{last ? 'Done' : 'Next'}</Text>
          </Pressable>
        </View>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  welcomeLayer: {
    ...StyleSheet.absoluteFill,
    justifyContent: 'flex-end',
    zIndex: 40,
    paddingHorizontal: 16,
    paddingBottom: Platform.OS === 'web' ? 110 : 120,
  },
  welcomeDim: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(20,18,16,0.45)',
  },
  welcomeCard: {
    width: '100%',
    maxWidth: 420,
    alignSelf: 'center',
    backgroundColor: Colors.bgElevated,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: 'rgba(214,180,119,0.4)',
    paddingHorizontal: 24,
    paddingTop: 28,
    paddingBottom: 22,
    alignItems: 'center',
    zIndex: 2,
  },
  orbitWrap: {
    width: 72,
    height: 72,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  ring: {
    position: 'absolute',
    borderWidth: 1.2,
    borderRadius: 999,
  },
  ringOuter: {
    width: 68,
    height: 68,
    borderColor: 'rgba(214,180,119,0.7)',
  },
  ringInner: {
    width: 48,
    height: 48,
    borderColor: 'rgba(245,236,220,0.4)',
  },
  core: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: Colors.accent,
  },
  eyebrow: {
    color: Colors.accent,
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1.4,
    textTransform: 'uppercase',
  },
  name: {
    color: Colors.text,
    fontFamily: Fonts.serifBold,
    fontSize: 32,
    letterSpacing: -0.6,
    marginTop: 4,
    textAlign: 'center',
  },
  lead: {
    color: Colors.textSecondary,
    fontSize: 15,
    lineHeight: 22,
    textAlign: 'center',
    marginTop: 8,
    marginBottom: 14,
    maxWidth: 300,
  },
  welcomeWays: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 18,
    alignSelf: 'stretch',
  },
  welcomeWay: {
    flex: 1,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: 'rgba(214,180,119,0.35)',
    backgroundColor: 'rgba(214,180,119,0.08)',
    paddingVertical: 10,
    paddingHorizontal: 6,
    alignItems: 'center',
  },
  welcomeWayTitle: {
    color: Colors.accent,
    fontFamily: Fonts.sansBold,
    fontSize: 11,
    letterSpacing: 0.6,
    textTransform: 'uppercase',
    marginBottom: 4,
  },
  welcomeWayBody: {
    color: Colors.textSecondary,
    fontSize: 11,
    lineHeight: 14,
    textAlign: 'center',
  },
  primary: {
    backgroundColor: Colors.accentStrong,
    borderRadius: Radii.full,
    paddingHorizontal: 22,
    paddingVertical: 12,
    minWidth: 160,
    alignItems: 'center',
  },
  primaryTxt: { color: Colors.bg, fontWeight: '800', fontSize: 14 },
  ghost: { marginTop: 12, paddingVertical: 8 },
  ghostTxt: { color: Colors.textMuted, fontWeight: '600', fontSize: 13 },
  tourCard: {
    width: '100%',
    maxWidth: 400,
    backgroundColor: Colors.bgElevated,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: 'rgba(214,180,119,0.42)',
    paddingHorizontal: 18,
    paddingTop: 14,
    paddingBottom: 16,
  },
  tourTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 8,
  },
  tabPill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: Colors.accentSoft,
    borderWidth: 1,
    borderColor: 'rgba(214,180,119,0.45)',
  },
  tabPillTxt: {
    color: Colors.accent,
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.6,
    textTransform: 'uppercase',
  },
  stepCount: { flex: 1, color: Colors.textMuted, fontSize: 12, fontWeight: '700' },
  skip: { color: Colors.textMuted, fontSize: 13, fontWeight: '700' },
  tourTitle: {
    color: Colors.text,
    fontFamily: Fonts.serifBold,
    fontSize: 20,
    marginTop: 10,
    letterSpacing: -0.3,
  },
  tourBody: {
    color: Colors.textSecondary,
    fontSize: 14,
    lineHeight: 20,
    marginTop: 6,
  },
  dots: { flexDirection: 'row', gap: 5, marginTop: 14 },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: 'rgba(245,236,220,0.18)' },
  dotOn: { backgroundColor: Colors.accent, width: 14 },
  tourActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 14,
  },
  backBtn: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: Radii.md,
    borderWidth: 1,
    borderColor: Colors.borderStrong,
    alignItems: 'center',
  },
  backSpacer: { flex: 1 },
  backTxt: { color: Colors.textSecondary, fontWeight: '700', fontSize: 14 },
  nextBtn: { flex: 1.4, minWidth: 0, borderRadius: Radii.md },
  viz: {
    width: 56,
    height: 56,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 6,
    alignSelf: 'flex-start',
  },
  vizRing: {
    position: 'absolute',
    borderWidth: 1.2,
    borderRadius: 999,
    borderColor: 'rgba(214,180,119,0.55)',
  },
  vizCore: {
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: Colors.accent,
  },
  vizRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 8,
    alignSelf: 'flex-start',
  },
  vizSearch: {
    marginTop: 8,
    alignSelf: 'stretch',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: Colors.borderStrong,
    backgroundColor: Colors.bgCard,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  vizSearchTxt: { color: Colors.textMuted, fontSize: 13, fontWeight: '600' },
  vizDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: Colors.accent,
  },
  vizDotMid: { backgroundColor: Colors.textSecondary },
  vizLine: {
    width: 18,
    height: 2,
    backgroundColor: 'rgba(214,180,119,0.45)',
    borderRadius: 1,
  },
});
