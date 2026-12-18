import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Easing, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, Defs, Path, RadialGradient, Stop } from 'react-native-svg';
import { PrimaryButton } from '@/components/ui';
import { getMutualsWithPeer } from '@/constants/mockData';
import { Colors, Fonts, Radii, Spacing } from '@/constants/theme';
import { useApp } from '@/context/AppContext';
import type { ConnectionMethod } from '@/lib/circleLayers';

function methodFromLabel(label: string): ConnectionMethod {
  const s = label.toLowerCase();
  if (s.includes('phrase')) return 'phrase';
  if (s.includes('qr')) return 'qr';
  if (s.includes('link')) return 'link';
  if (s.includes('ble') || s.includes('near')) return 'ble';
  return 'manual';
}

const AnimatedPath = Animated.createAnimatedComponent(Path);
const AnimatedCircle = Animated.createAnimatedComponent(Circle);

const ARC_TOP = 118;
const ARC_BOTTOM = 102;
const STAGE_W = 220;
const STAGE_H = 120;

function mutualLine(name: string, total: number) {
  if (total <= 0) return `You and ${name} are just getting started. No mutuals yet.`;
  if (total === 1) return `You and ${name} have 1 mutual.`;
  return `You and ${name} have ${total} mutuals.`;
}

function peerInitials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] || ''}${parts[1][0] || ''}`.toUpperCase();
}

/** Short ember bond: two nodes, arcs draw once, soft glow. */
function ConnectionBond({ peerLabel }: { peerLabel: string }) {
  const [drawTop] = useState(() => new Animated.Value(0));
  const [drawBottom] = useState(() => new Animated.Value(0));
  const [glow] = useState(() => new Animated.Value(0));
  const [nodeScale] = useState(() => new Animated.Value(0.7));
  const [pulse] = useState(() => new Animated.Value(0.35));

  useEffect(() => {
    drawTop.setValue(0);
    drawBottom.setValue(0);
    glow.setValue(0);
    nodeScale.setValue(0.7);
    pulse.setValue(0.35);

    Animated.sequence([
      Animated.parallel([
        Animated.spring(nodeScale, { toValue: 1, friction: 6, tension: 80, useNativeDriver: true }),
        Animated.timing(drawTop, {
          toValue: 1,
          duration: 700,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: false,
        }),
        Animated.timing(drawBottom, {
          toValue: 1,
          duration: 900,
          delay: 120,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: false,
        }),
        Animated.timing(glow, {
          toValue: 1,
          duration: 900,
          easing: Easing.out(Easing.quad),
          useNativeDriver: false,
        }),
      ]),
      Animated.timing(pulse, {
        toValue: 1,
        duration: 500,
        easing: Easing.inOut(Easing.sin),
        useNativeDriver: false,
      }),
      Animated.timing(pulse, {
        toValue: 0.55,
        duration: 400,
        easing: Easing.out(Easing.quad),
        useNativeDriver: false,
      }),
    ]).start();
  }, [drawTop, drawBottom, glow, nodeScale, pulse]);

  const topDash = drawTop.interpolate({
    inputRange: [0, 1],
    outputRange: [ARC_TOP, 0],
  });
  const bottomDash = drawBottom.interpolate({
    inputRange: [0, 1],
    outputRange: [ARC_BOTTOM, 0],
  });
  const glowOpacity = Animated.multiply(glow, pulse);

  return (
    <View style={styles.bondWrap}>
      <Animated.View style={[styles.glowBlob, { opacity: glowOpacity }]} />
      <Svg width={STAGE_W} height={STAGE_H} viewBox={`0 0 ${STAGE_W} ${STAGE_H}`}>
        <Defs>
          <RadialGradient id="emberGlow" cx="50%" cy="50%" r="50%">
            <Stop offset="0%" stopColor={Colors.accent} stopOpacity="0.55" />
            <Stop offset="100%" stopColor={Colors.accent} stopOpacity="0" />
          </RadialGradient>
        </Defs>
        <AnimatedCircle cx={STAGE_W / 2} cy={STAGE_H / 2} r={36} fill="url(#emberGlow)" opacity={glow} />
        <AnimatedPath
          d={`M 44 ${STAGE_H / 2} C 80 18, 140 18, ${STAGE_W - 44} ${STAGE_H / 2}`}
          stroke={Colors.accent}
          strokeWidth={2.2}
          fill="none"
          strokeLinecap="round"
          strokeDasharray={`${ARC_TOP}`}
          strokeDashoffset={topDash}
          opacity={0.95}
        />
        <AnimatedPath
          d={`M 44 ${STAGE_H / 2} C 80 ${STAGE_H - 18}, 140 ${STAGE_H - 18}, ${STAGE_W - 44} ${STAGE_H / 2}`}
          stroke="rgba(214,180,119,0.55)"
          strokeWidth={1.6}
          fill="none"
          strokeLinecap="round"
          strokeDasharray={`${ARC_BOTTOM}`}
          strokeDashoffset={bottomDash}
        />
      </Svg>

      <Animated.View
        style={[styles.node, styles.nodeLeft, { transform: [{ scale: nodeScale }] }]}
      >
        <Text style={styles.nodeTxt}>You</Text>
      </Animated.View>
      <Animated.View
        style={[styles.node, styles.nodeRight, { transform: [{ scale: nodeScale }] }]}
      >
        <Text style={styles.nodeTxt}>{peerInitials(peerLabel)}</Text>
      </Animated.View>
    </View>
  );
}

export default function ConnectSuccess() {
  const {
    name = 'New connection',
    method = 'Connect',
    personId = '',
  } = useLocalSearchParams<{
    name?: string;
    method?: string;
    personId?: string;
  }>();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { addConnection, refreshNetwork } = useApp();
  const wentRef = useRef(false);

  const displayName = String(name);
  const peerKey = String(personId || name);
  const mutuals = useMemo(() => getMutualsWithPeer(peerKey), [peerKey]);

  const goOrbit = () => {
    if (wentRef.current) return;
    wentRef.current = true;
    if (router.canDismiss()) router.dismissAll();
    router.navigate({
      pathname: '/',
      params: peerKey && peerKey !== 'me' ? { celebrate: peerKey } : undefined,
    });
  };

  useEffect(() => {
    const how = String(method);
    addConnection(peerKey, {
      method: methodFromLabel(how),
      howWeMet: how,
      name: displayName,
    });
    void refreshNetwork();
    void import('@/lib/analytics').then((m) =>
      m.trackConnect({ name: displayName, method: how })
    );
    // Brief bond beat, then land on orbit with the new spoke blipping.
    const t = setTimeout(goOrbit, 1600);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- one-shot on mount
  }, []);

  const visibleNames = mutuals.visible
    .slice(0, 3)
    .map((p) => p.firstName || p.name)
    .filter(Boolean);

  return (
    <View style={[styles.screen, { paddingTop: insets.top + 28, paddingBottom: insets.bottom + 24 }]}>
      <ConnectionBond peerLabel={displayName} />

      <Text style={styles.title}>Connected</Text>
      <Text style={styles.body}>
        You + {displayName} · {String(method)}
      </Text>

      <View style={styles.card}>
        <Text style={styles.cardLabel}>MUTUALS</Text>
        <Text style={styles.mutualHero}>{mutualLine(displayName, mutuals.total)}</Text>
        {visibleNames.length > 0 ? (
          <Text style={styles.cardText}>
            {visibleNames.join(', ')}
            {mutuals.visible.length > visibleNames.length ? '…' : ''}
          </Text>
        ) : null}
        {mutuals.hiddenCount > 0 ? (
          <Text style={styles.privacy}>
            {mutuals.hiddenCount === 1 ? '+1 private' : `+${mutuals.hiddenCount} private`}
          </Text>
        ) : mutuals.total === 0 ? (
          <Text style={styles.privacy}>None yet</Text>
        ) : null}
      </View>

      <PrimaryButton
        handoff
        title="See on Orbit"
        onPress={goOrbit}
        style={{ width: '100%', marginTop: 24 }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: Colors.bg,
    paddingHorizontal: Spacing.xl,
    alignItems: 'center',
  },
  bondWrap: {
    width: STAGE_W,
    height: STAGE_H,
    marginBottom: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  glowBlob: {
    position: 'absolute',
    width: 120,
    height: 70,
    borderRadius: 60,
    backgroundColor: 'rgba(214,180,119,0.22)',
  },
  node: {
    position: 'absolute',
    top: STAGE_H / 2 - 22,
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: Colors.bgElevated,
    borderWidth: 1.5,
    borderColor: 'rgba(214,180,119,0.55)',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: Colors.accent,
    shadowOpacity: 0.35,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 0 },
  },
  nodeLeft: { left: 8 },
  nodeRight: { right: 8 },
  nodeTxt: {
    color: Colors.accent,
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 0.3,
  },
  title: {
    color: Colors.text,
    fontFamily: Fonts.serifBold,
    fontSize: 28,
    letterSpacing: -0.4,
    textAlign: 'center',
  },
  body: {
    color: Colors.textSecondary,
    textAlign: 'center',
    marginTop: 10,
    lineHeight: 22,
    fontSize: 15,
    maxWidth: 360,
  },
  card: {
    marginTop: 28,
    width: '100%',
    backgroundColor: Colors.bgCard,
    borderRadius: Radii.lg,
    borderWidth: 1,
    borderColor: 'rgba(214,180,119,0.32)',
    padding: 18,
  },
  cardLabel: { color: Colors.accent, fontSize: 11, letterSpacing: 1.5, fontWeight: '700' },
  mutualHero: {
    color: Colors.text,
    fontFamily: Fonts.serifBold,
    fontSize: 22,
    letterSpacing: -0.3,
    lineHeight: 28,
    marginTop: 10,
  },
  cardText: { color: Colors.textSecondary, marginTop: 10, lineHeight: 20, fontSize: 14 },
  privacy: { color: Colors.textMuted, marginTop: 10, lineHeight: 18, fontSize: 12 },
});
