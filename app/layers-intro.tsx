import React, { useEffect, useState } from 'react';
import { Animated, Easing, Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { PrimaryButton } from '@/components/ui';
import { Logo } from '@/components/Logo';
import { Colors, Fonts, Radii, Spacing, Typography } from '@/constants/theme';
import { useApp } from '@/context/AppContext';
import { ORBIT_LAYER_RING } from '@/lib/orbitVisual';

/**
 * First screen after profile setup: Known vs Circle vs Pulse link,
 * then a short pre-orbit reveal before tabs.
 */
export default function LayersIntroScreen() {
  const insets = useSafeAreaInsets();
  const { completeLayersIntro } = useApp();
  const [busy, setBusy] = useState(false);
  const [phase, setPhase] = useState<'teach' | 'reveal'>('teach');

  const [logoScale] = useState(() => new Animated.Value(0.72));
  const [logoOpacity] = useState(() => new Animated.Value(0));
  const [lineOpacity] = useState(() => new Animated.Value(0));
  const [lineY] = useState(() => new Animated.Value(12));
  const [checkScale] = useState(() => new Animated.Value(0.4));
  const [checkOpacity] = useState(() => new Animated.Value(0));

  const startReveal = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await completeLayersIntro();
      setPhase('reveal');
    } catch {
      setBusy(false);
    }
  };

  useEffect(() => {
    if (phase !== 'reveal') return;
    logoScale.setValue(0.72);
    logoOpacity.setValue(0);
    lineOpacity.setValue(0);
    lineY.setValue(12);
    checkScale.setValue(0.4);
    checkOpacity.setValue(0);

    Animated.sequence([
      Animated.parallel([
        Animated.timing(logoOpacity, {
          toValue: 1,
          duration: 420,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
        Animated.spring(logoScale, {
          toValue: 1,
          friction: 7,
          tension: 80,
          useNativeDriver: true,
        }),
      ]),
      Animated.parallel([
        Animated.timing(lineOpacity, {
          toValue: 1,
          duration: 480,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
        Animated.timing(lineY, {
          toValue: 0,
          duration: 480,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
      ]),
      Animated.parallel([
        Animated.spring(checkScale, {
          toValue: 1,
          friction: 5,
          tension: 120,
          useNativeDriver: true,
        }),
        Animated.timing(checkOpacity, {
          toValue: 1,
          duration: 280,
          useNativeDriver: true,
        }),
      ]),
      Animated.delay(640),
    ]).start(({ finished }) => {
      if (!finished) return;
      router.replace('/(tabs)');
    });
  }, [phase, logoOpacity, logoScale, lineOpacity, lineY, checkScale, checkOpacity]);

  if (phase === 'reveal') {
    return (
      <View
        style={[
          styles.reveal,
          { paddingTop: insets.top + 24, paddingBottom: insets.bottom + 28 },
        ]}
      >
        <Animated.View
          style={{
            opacity: logoOpacity,
            transform: [{ scale: logoScale }],
            alignItems: 'center',
          }}
        >
          <Logo markOnly size={64} />
          <Text style={styles.revealBrand}>CIRCLE</Text>
        </Animated.View>

        <Animated.Text
          style={[
            styles.revealLine,
            { opacity: lineOpacity, transform: [{ translateY: lineY }] },
          ]}
        >
          Turning passive familiarity into warm intro
        </Animated.Text>

        <Animated.View
          style={[
            styles.checkWrap,
            { opacity: checkOpacity, transform: [{ scale: checkScale }] },
          ]}
        >
          <View style={styles.checkRing}>
            <Ionicons name="checkmark" size={28} color={Colors.accent} />
          </View>
        </Animated.View>
      </View>
    );
  }

  return (
    <View style={[styles.screen, { paddingTop: insets.top + 12, paddingBottom: insets.bottom + 20 }]}>
      <View style={styles.top}>
        <Logo size={26} />
      </View>

      <Text style={styles.title}>Three ways to add</Text>
      <Text style={styles.lead}>
        Add contacts as Known — when you both add each other, you’re in Circle. Or connect in
        person. A Pulse link lets people message you without Circle or an intro.
      </Text>

      <View style={styles.list}>
        <Way
          color={Colors.accent}
          icon="people-outline"
          title="Known"
          body="Add contacts you know. When they add you back, you’re both in Circle."
        />
        <Way
          color={ORBIT_LAYER_RING.circle}
          icon="planet-outline"
          title="Circle"
          body="Not both in Known yet? Meet in person with phrase or QR."
        />
        <Way
          color={Colors.cyan}
          icon="link-outline"
          title="Pulse link"
          body="Let people message you without Circle or an intro."
        />
      </View>

      <PrimaryButton
        handoff
        title={busy ? 'Continuing…' : 'Continue'}
        onPress={() => void startReveal()}
        disabled={busy}
      />
      <Pressable onPress={() => void startReveal()} disabled={busy} style={styles.skip} hitSlop={10}>
        <Text style={styles.skipTxt}>Continue without adding anyone</Text>
      </Pressable>
    </View>
  );
}

function Way({
  color,
  icon,
  title,
  body,
}: {
  color: string;
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  body: string;
}) {
  return (
    <View style={styles.way}>
      <View style={[styles.wayIcon, { backgroundColor: color + '1A', borderColor: color + '55' }]}>
        <Ionicons name={icon} size={18} color={color} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={styles.wayTitle}>{title}</Text>
        <Text style={styles.wayBody}>{body}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: Colors.bg,
    paddingHorizontal: Spacing.lg,
  },
  top: { marginBottom: 12 },
  title: {
    ...Typography.hero,
    fontSize: 28,
    marginBottom: 8,
  },
  lead: {
    ...Typography.bodySm,
    color: Colors.textSecondary,
    marginBottom: 22,
    maxWidth: 360,
  },
  list: {
    gap: 12,
    marginBottom: 28,
    padding: 16,
    borderRadius: Radii.xl,
    backgroundColor: Colors.bgCard,
    borderWidth: 1,
    borderColor: Colors.borderStrong,
  },
  way: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
  },
  wayIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
  },
  wayTitle: {
    color: Colors.text,
    fontFamily: Fonts.sansSemi,
    fontSize: 16,
    marginBottom: 3,
  },
  wayBody: {
    color: Colors.textMuted,
    fontFamily: Fonts.sans,
    fontSize: 13,
    lineHeight: 18,
  },
  skip: { alignItems: 'center', marginTop: 14, paddingVertical: 8 },
  skipTxt: { color: Colors.textMuted, fontFamily: Fonts.sansMedium, fontSize: 13 },
  reveal: {
    flex: 1,
    backgroundColor: Colors.bg,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 32,
    gap: 28,
  },
  revealBrand: {
    marginTop: 14,
    color: Colors.text,
    fontFamily: Fonts.wordmarkSemi,
    fontSize: 18,
    letterSpacing: 3.2,
  },
  revealLine: {
    color: Colors.text,
    fontFamily: Fonts.serifBold,
    fontSize: 22,
    lineHeight: 30,
    letterSpacing: -0.3,
    textAlign: 'center',
    maxWidth: 300,
  },
  checkWrap: {
    marginTop: 8,
    width: 64,
    height: 64,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkRing: {
    width: 56,
    height: 56,
    borderRadius: 28,
    borderWidth: 2.5,
    borderColor: Colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(214, 180, 119, 0.12)',
  },
});
