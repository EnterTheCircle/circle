import React, { useState } from 'react';
import {
  Animated,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { BlurView } from 'expo-blur';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Colors, Fonts, Radii } from '@/constants/theme';
import { ORBIT_LAYER_RING } from '@/lib/orbitVisual';
import { useApp } from '@/context/AppContext';

const NATIVE = Platform.OS !== 'web';

/**
 * ? overlay on Orbit — keeps the constellation visible underneath.
 * Page 1: Circle / Known / You.
 * Page 2: How Known → Circle (visual).
 * Page 3: Discover / Intros / Profile / Add.
 */
export function CircleQuickGuide({ onClose }: { onClose: () => void }) {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const { firstMutualLanded, demoMode } = useApp();
  const simple = !demoMode && !firstMutualLanded;
  const [page, setPage] = useState(0);
  const [fade] = useState(() => new Animated.Value(1));
  const cardW = Math.min(width - 28, 392);
  const last = simple ? 1 : 2;

  const go = (next: number) => {
    Animated.timing(fade, { toValue: 0, duration: 100, useNativeDriver: NATIVE }).start(() => {
      setPage(next);
      Animated.timing(fade, { toValue: 1, duration: 140, useNativeDriver: NATIVE }).start();
    });
  };

  const kickers = simple ? (['People', 'Orbit'] as const) : (['Orbit', 'Connect', 'Tabs'] as const);

  return (
    <View style={styles.layer} pointerEvents="box-none">
      <Pressable style={styles.veil} onPress={onClose} accessibilityLabel="Close" />

      <View
        style={[
          styles.cardWrap,
          {
            width: cardW,
            bottom: Math.max(insets.bottom, 10) + 96,
          },
        ]}
        pointerEvents="box-none"
      >
        <View style={styles.card}>
          <BlurView intensity={42} tint="dark" style={StyleSheet.absoluteFill} />
          <View style={styles.cardInner}>
            <View style={styles.top}>
              <Text style={styles.kicker}>{kickers[page]}</Text>
              <View style={styles.dots}>
                {(simple ? [0, 1] : [0, 1, 2]).map((i) => (
                  <Pressable key={i} onPress={() => go(i)} hitSlop={8}>
                    <View style={[styles.dot, page === i && styles.dotOn]} />
                  </Pressable>
                ))}
              </View>
              <Pressable onPress={onClose} hitSlop={12} accessibilityRole="button">
                <Ionicons name="close" size={18} color={Colors.textMuted} />
              </Pressable>
            </View>

            <Animated.View style={{ opacity: fade }}>
              {simple && page === 0 ? <FirstPeopleExplain /> : null}
              {simple && page === 1 ? <FirstOrbitExplain /> : null}
              {!simple && page === 0 ? <OrbitExplain /> : null}
              {!simple && page === 1 ? <ConnectExplain /> : null}
              {!simple && page === 2 ? <TabsExplain /> : null}
            </Animated.View>

            <View style={styles.actions}>
              {page === 0 ? (
                <Pressable onPress={onClose} hitSlop={8} style={styles.linkBtn}>
                  <Text style={styles.linkTxt}>Close</Text>
                </Pressable>
              ) : (
                <Pressable onPress={() => go(page - 1)} hitSlop={8} style={styles.linkBtn}>
                  <Text style={styles.linkTxt}>Back</Text>
                </Pressable>
              )}
              <Pressable
                style={({ pressed }) => [styles.primary, pressed && { opacity: 0.88 }]}
                onPress={page === last ? onClose : () => go(page + 1)}
              >
                <Text style={styles.primaryTxt}>{page === last ? 'Got it' : 'Next'}</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </View>
    </View>
  );
}

function FirstPeopleExplain() {
  return (
    <View>
      <Text style={styles.title}>Three ways to add</Text>
      <Text style={styles.sub}>Tap + anytime — pick the path that fits.</Text>
      <Row
        ring="known"
        title="Known"
        body="Add contacts you know. When you both add each other, you’re in Circle."
      />
      <Row
        ring="circle"
        title="Circle"
        body="Not both in Known yet? Connect in person with phrase or QR."
      />
      <Row
        ring="you"
        title="Pulse link"
        body="Let people message you without Circle or an intro."
      />
    </View>
  );
}

function FirstOrbitExplain() {
  return (
    <View>
      <Text style={styles.title}>See your orbit</Text>
      <Text style={styles.sub}>People you add show up around you.</Text>
    </View>
  );
}

function OrbitExplain() {
  return (
    <View>
      <Text style={styles.title}>Your orbit</Text>
      <Text style={styles.sub}>What the rings mean</Text>

      <Row
        ring="circle"
        title="Circle"
        body="People you’re both connected with. Solid green. Intros start here."
      />
      <Row
        ring="known"
        title="Known"
        body="People you’ve added from contacts. Dimmer ring — not Circle yet."
      />
      <Row ring="you" title="You" body="Center of your orbit. Champagne gold." />
    </View>
  );
}

/**
 * Visual: both in Known → Circle. In-person QR/phrase. Pulse for messaging.
 */
function ConnectExplain() {
  return (
    <View>
      <Text style={styles.title}>How adding works</Text>
      <Text style={styles.sub}>Known · Circle · Pulse link</Text>

      <View style={[styles.scene, styles.sceneEasy]}>
        <View style={styles.sceneHead}>
          <View style={styles.easePillEasy}>
            <Text style={styles.easePillEasyTxt}>Known</Text>
          </View>
          <Text style={styles.sceneLabel}>
            You add them. They add you. You’re both in Circle.
          </Text>
        </View>
        <View style={styles.sceneRow}>
          <MiniNode kind="known" label="You" />
          <View style={styles.sceneMid}>
            <Ionicons name="swap-horizontal" size={15} color={Colors.accent} />
            <Text style={styles.sceneChip}>Both add</Text>
            <Text style={styles.sceneHint}>→ Circle</Text>
          </View>
          <MiniNode kind="known" label="Them" />
        </View>
      </View>

      <View style={[styles.scene, styles.sceneEasy]}>
        <View style={styles.sceneHead}>
          <View style={styles.easePillEasy}>
            <Text style={styles.easePillEasyTxt}>Circle</Text>
          </View>
          <Text style={styles.sceneLabel}>
            Haven’t both added each other in Known? Meet in person and scan QR.
          </Text>
        </View>
        <View style={styles.sceneRow}>
          <MiniNode kind="alone" label="You" />
          <View style={styles.sceneMid}>
            <Ionicons name="qr-code-outline" size={15} color={Colors.accent} />
            <Text style={styles.sceneChip}>In person</Text>
            <Text style={styles.sceneHint}>QR · phrase</Text>
          </View>
          <MiniNode kind="circle" label="Them" />
        </View>
      </View>

      <View style={[styles.scene, styles.sceneEasy]}>
        <View style={styles.sceneHead}>
          <View style={styles.easePillEasy}>
            <Text style={styles.easePillEasyTxt}>Pulse link</Text>
          </View>
          <Text style={styles.sceneLabel}>
            Share so people can message you — no Circle or intro needed.
          </Text>
        </View>
      </View>
    </View>
  );
}

function TabsExplain() {
  return (
    <View>
      <Text style={styles.title}>Where to go</Text>
      <Text style={styles.sub}>Bottom bar · plus to add</Text>

      <TabRow
        icon="compass-outline"
        title="Discover"
        body="Swipe right to Message or Connect · left to Ask for intro or Remove."
      />
      <TabRow
        icon="git-network-outline"
        title="Intros"
        body="Asks and replies. Swipe Pulse chats left to close them."
      />
      <TabRow
        icon="person-outline"
        title="Profile"
        body="Photo, Open to, privacy, settings."
      />
      <TabRow
        icon="person-add-outline"
        title="Add +"
        body="Known from contacts · Circle via phrase or QR · Pulse link to message without Circle."
        accent
      />
    </View>
  );
}

function MiniNode({
  kind,
  label,
}: {
  kind: 'circle' | 'known' | 'alone';
  label: string;
}) {
  return (
    <View style={styles.miniWrap}>
      <View
        style={[
          styles.mini,
          kind === 'circle' && styles.miniCircle,
          kind === 'known' && styles.miniKnown,
          kind === 'alone' && styles.miniAlone,
        ]}
      />
      <Text style={styles.miniLabel}>{label}</Text>
    </View>
  );
}

function Row({
  ring,
  title,
  body,
}: {
  ring: 'circle' | 'known' | 'you';
  title: string;
  body: string;
}) {
  return (
    <View style={styles.row}>
      <View
        style={[
          styles.ring,
          ring === 'circle' && { borderColor: ORBIT_LAYER_RING.circle },
          ring === 'known' && styles.ringKnown,
          ring === 'you' && styles.ringYou,
        ]}
      />
      <View style={styles.rowCopy}>
        <Text style={styles.rowTitle}>{title}</Text>
        <Text style={styles.rowBody}>{body}</Text>
      </View>
    </View>
  );
}

function TabRow({
  icon,
  title,
  body,
  accent,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  body: string;
  accent?: boolean;
}) {
  return (
    <View style={styles.row}>
      <View style={[styles.tabIcon, accent && styles.tabIconAccent]}>
        <Ionicons name={icon} size={16} color={accent ? Colors.bg : Colors.accent} />
      </View>
      <View style={styles.rowCopy}>
        <Text style={styles.rowTitle}>{title}</Text>
        <Text style={styles.rowBody}>{body}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  layer: {
    ...StyleSheet.absoluteFill,
    zIndex: 120,
    elevation: 120,
    alignItems: 'center',
  },
  veil: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(5,5,5,0.38)',
  },
  cardWrap: {
    position: 'absolute',
    alignSelf: 'center',
    zIndex: 2,
  },
  card: {
    width: '100%',
    borderRadius: 24,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(214,180,119,0.28)',
    backgroundColor: 'rgba(16,14,12,0.88)',
  },
  cardInner: {
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 14,
  },
  top: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  kicker: {
    color: Colors.accent,
    fontFamily: Fonts.sansSemi,
    fontSize: 10,
    letterSpacing: 1.5,
    textTransform: 'uppercase',
    width: 64,
  },
  title: {
    color: Colors.text,
    fontFamily: Fonts.serifBold,
    fontSize: 20,
    letterSpacing: -0.3,
  },
  sub: {
    color: Colors.textMuted,
    fontSize: 12,
    marginTop: 2,
    marginBottom: 12,
  },
  scene: {
    borderRadius: 16,
    borderWidth: 1,
    borderColor: 'rgba(214,180,119,0.22)',
    backgroundColor: 'rgba(255,255,255,0.04)',
    paddingVertical: 10,
    paddingHorizontal: 12,
    marginBottom: 10,
    alignItems: 'center',
  },
  sceneEasy: {
    borderColor: 'rgba(214,180,119,0.42)',
    backgroundColor: 'rgba(214,180,119,0.07)',
  },
  sceneHead: {
    alignItems: 'center',
    gap: 4,
    marginBottom: 8,
  },
  easePillEasy: {
    backgroundColor: Colors.accent,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
  },
  easePillEasyTxt: {
    color: Colors.bg,
    fontFamily: Fonts.sansBold,
    fontSize: 9,
    letterSpacing: 0.8,
    textTransform: 'uppercase',
  },
  sceneLabel: {
    color: Colors.textSecondary,
    fontFamily: Fonts.sansSemi,
    fontSize: 11,
    letterSpacing: 0.2,
    textAlign: 'center',
  },
  sceneRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  sceneMid: {
    alignItems: 'center',
    gap: 3,
    minWidth: 118,
  },
  sceneChip: {
    color: Colors.accent,
    fontFamily: Fonts.sansSemi,
    fontSize: 11,
    textAlign: 'center',
  },
  sceneHint: {
    color: 'rgba(214,180,119,0.75)',
    fontSize: 9,
    textAlign: 'center',
  },
  miniWrap: { alignItems: 'center', gap: 4, width: 52 },
  mini: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
  },
  miniCircle: {
    borderColor: ORBIT_LAYER_RING.circle,
    backgroundColor: 'rgba(52,211,153,0.18)',
  },
  miniKnown: {
    borderColor: ORBIT_LAYER_RING.known,
    borderStyle: 'dashed',
    borderWidth: 1.5,
    backgroundColor: 'transparent',
  },
  miniAlone: {
    borderColor: 'rgba(214,180,119,0.45)',
    borderStyle: 'dashed',
    borderWidth: 1.5,
    backgroundColor: 'rgba(214,180,119,0.06)',
  },
  miniLabel: {
    color: Colors.textMuted,
    fontSize: 10,
    fontFamily: Fonts.sansSemi,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    paddingVertical: 8,
  },
  ring: {
    width: 18,
    height: 18,
    borderRadius: 9,
    borderWidth: 2.2,
    marginTop: 2,
    backgroundColor: 'transparent',
  },
  ringKnown: {
    borderColor: ORBIT_LAYER_RING.known,
    borderStyle: 'dashed',
    borderWidth: 1.5,
  },
  ringYou: {
    borderColor: Colors.accent,
    shadowColor: Colors.accent,
    shadowOpacity: 0.65,
    shadowRadius: 5,
    shadowOffset: { width: 0, height: 0 },
  },
  tabIcon: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Colors.accentSoft,
    marginTop: 0,
  },
  tabIconAccent: {
    backgroundColor: Colors.accent,
  },
  rowCopy: { flex: 1, minWidth: 0 },
  rowTitle: {
    color: Colors.text,
    fontFamily: Fonts.sansSemi,
    fontSize: 14,
  },
  rowBody: {
    color: Colors.textSecondary,
    fontSize: 12,
    lineHeight: 16,
    marginTop: 2,
  },
  dots: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: 'rgba(244,240,232,0.22)',
  },
  dotOn: { backgroundColor: Colors.accent, width: 14 },
  actions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 10,
  },
  linkBtn: { paddingVertical: 12, paddingHorizontal: 4, minWidth: 52 },
  linkTxt: {
    color: Colors.textMuted,
    fontFamily: Fonts.sansSemi,
    fontSize: 13,
  },
  primary: {
    flex: 1,
    backgroundColor: Colors.accent,
    borderRadius: Radii.full,
    paddingVertical: 12,
    alignItems: 'center',
  },
  primaryTxt: {
    color: Colors.bg,
    fontFamily: Fonts.sansBold,
    fontSize: 14,
  },
});
