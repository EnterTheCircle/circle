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
import { Colors, Fonts, Radii } from '@/constants/theme';
import { ORBIT_LAYER_RING } from '@/lib/orbitVisual';

const NATIVE = Platform.OS !== 'web';

/**
 * ? walkthrough — visual orbit + Known/Circle/Pulse + tabs.
 * Less copy, more pointing at what you see.
 */
export function CircleQuickGuide({ onClose }: { onClose: () => void }) {
  const { width } = useWindowDimensions();
  const [page, setPage] = useState(0);
  const [fade] = useState(() => new Animated.Value(1));
  const cardW = Math.min(width - 28, 392);
  const last = 2;
  const kickers = ['Orbit', 'Add', 'Go'] as const;

  const go = (next: number) => {
    Animated.timing(fade, { toValue: 0, duration: 100, useNativeDriver: NATIVE }).start(() => {
      setPage(next);
      Animated.timing(fade, { toValue: 1, duration: 140, useNativeDriver: NATIVE }).start();
    });
  };

  return (
    <View style={styles.layer} pointerEvents="box-none">
      <Pressable style={styles.veil} onPress={onClose} accessibilityLabel="Close" />

      <View
        style={[
          styles.cardWrap,
          {
            width: cardW,
            bottom: 110,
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
                {[0, 1, 2].map((i) => (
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
              {page === 0 ? <OrbitExplain /> : null}
              {page === 1 ? <ConnectExplain /> : null}
              {page === 2 ? <TabsExplain /> : null}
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

/** Mini “full Circle” diagram with callouts — You / green Circle / dashed Known / glowing +. */
function OrbitDiagram({ highlight }: { highlight?: 'you' | 'circle' | 'known' | 'plus' }) {
  return (
    <View style={styles.diagram}>
      <View style={styles.orbitStage}>
        <View style={styles.orbitRing} />
        <View style={[styles.orbitNode, styles.orbitYou, highlight === 'you' && styles.calloutOn]}>
          <Text style={styles.orbitYouTxt}>You</Text>
        </View>
        <View style={[styles.orbitNode, styles.orbitCircle, styles.posNE, highlight === 'circle' && styles.calloutOn]} />
        <View style={[styles.orbitNode, styles.orbitCircle, styles.posNW]} />
        <View style={[styles.orbitNode, styles.orbitKnown, styles.posSE, highlight === 'known' && styles.calloutOn]} />
        <View style={[styles.orbitNode, styles.orbitPlus, styles.posSW, highlight === 'plus' && styles.calloutOn]}>
          <Text style={styles.orbitPlusTxt}>+</Text>
        </View>
        {highlight === 'you' ? <Callout style={styles.callYou} text="You" /> : null}
        {highlight === 'circle' ? <Callout style={styles.callCircle} text="Circle" /> : null}
        {highlight === 'known' ? <Callout style={styles.callKnown} text="Known" /> : null}
        {highlight === 'plus' ? <Callout style={styles.callPlus} text="Add" /> : null}
      </View>
      <View style={styles.legendRow}>
        <LegendDot color={ORBIT_LAYER_RING.circle} label="Circle" />
        <LegendDot color={ORBIT_LAYER_RING.known} label="Known" dashed />
        <LegendDot color={Colors.accent} label="You" />
      </View>
    </View>
  );
}

function Callout({ text, style }: { text: string; style?: object }) {
  return (
    <View style={[styles.callout, style]}>
      <Text style={styles.calloutTxt}>{text}</Text>
    </View>
  );
}

function LegendDot({
  color,
  label,
  dashed,
}: {
  color: string;
  label: string;
  dashed?: boolean;
}) {
  return (
    <View style={styles.legendItem}>
      <View
        style={[
          styles.legendDot,
          { borderColor: color },
          dashed && { borderStyle: 'dashed' as const, borderWidth: 1.5 },
        ]}
      />
      <Text style={styles.legendTxt}>{label}</Text>
    </View>
  );
}

function OrbitExplain() {
  return (
    <View>
      <Text style={styles.title}>Your orbit</Text>
      <Text style={styles.sub}>Tap anyone · empty + glows until you add</Text>
      <OrbitDiagram highlight="plus" />
      <View style={styles.pinRow}>
        <Pin color={ORBIT_LAYER_RING.circle} title="Circle" line="Both connected" />
        <Pin color={ORBIT_LAYER_RING.known} title="Known" line="Soft add · dashed" dashed />
        <Pin color={Colors.accent} title="You" line="Center" />
      </View>
    </View>
  );
}

function ConnectExplain() {
  return (
    <View>
      <Text style={styles.title}>Three ways to add</Text>
      <Text style={styles.sub}>Known · Circle · Pulse</Text>

      <View style={[styles.scene, styles.sceneEasy]}>
        <View style={styles.sceneHead}>
          <View style={styles.easePillEasy}>
            <Text style={styles.easePillEasyTxt}>Known</Text>
          </View>
        </View>
        <View style={styles.sceneRow}>
          <MiniNode kind="known" label="You" />
          <View style={styles.sceneMid}>
            <Ionicons name="swap-horizontal" size={16} color={Colors.accent} />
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
        </View>
        <View style={styles.sceneRow}>
          <MiniNode kind="alone" label="You" />
          <View style={styles.sceneMid}>
            <Ionicons name="qr-code-outline" size={16} color={Colors.accent} />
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
          <Text style={styles.sceneLabel}>Message without Circle or an intro</Text>
        </View>
      </View>
    </View>
  );
}

function TabsExplain() {
  return (
    <View>
      <Text style={styles.title}>Find your way</Text>
      <Text style={styles.sub}>Swipe on Discover · + to add</Text>
      <TabRow icon="compass-outline" title="Discover" body="Swipe right Message · left Ask" />
      <TabRow icon="git-network-outline" title="Intros" body="Asks · Pulse · swipe to close" />
      <TabRow icon="person-add-outline" title="Add +" body="Known · Circle · Pulse" accent />
    </View>
  );
}

function Pin({
  color,
  title,
  line,
  dashed,
}: {
  color: string;
  title: string;
  line: string;
  dashed?: boolean;
}) {
  return (
    <View style={styles.pin}>
      <View
        style={[
          styles.pinDot,
          { borderColor: color },
          dashed && { borderStyle: 'dashed' as const, borderWidth: 1.5 },
        ]}
      />
      <Text style={styles.pinTitle}>{title}</Text>
      <Text style={styles.pinLine}>{line}</Text>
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
  diagram: { marginBottom: 10 },
  orbitStage: {
    height: 148,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 8,
  },
  orbitRing: {
    position: 'absolute',
    width: 118,
    height: 118,
    borderRadius: 59,
    borderWidth: 1,
    borderColor: 'rgba(214,180,119,0.22)',
  },
  orbitNode: {
    position: 'absolute',
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  orbitYou: {
    width: 36,
    height: 36,
    borderRadius: 18,
    borderColor: Colors.accent,
    backgroundColor: 'rgba(214,180,119,0.2)',
  },
  orbitYouTxt: {
    color: Colors.accent,
    fontFamily: Fonts.sansBold,
    fontSize: 9,
  },
  orbitCircle: {
    borderColor: ORBIT_LAYER_RING.circle,
    backgroundColor: 'rgba(52,211,153,0.2)',
  },
  orbitKnown: {
    borderColor: ORBIT_LAYER_RING.known,
    borderStyle: 'dashed',
    borderWidth: 1.5,
    backgroundColor: 'transparent',
  },
  orbitPlus: {
    borderColor: Colors.accent,
    borderStyle: 'dashed',
    borderWidth: 1.5,
    backgroundColor: 'rgba(214,180,119,0.12)',
  },
  orbitPlusTxt: {
    color: Colors.accent,
    fontFamily: Fonts.sansBold,
    fontSize: 14,
    marginTop: -1,
  },
  posNE: { top: 18, right: 54 },
  posNW: { top: 28, left: 48 },
  posSE: { bottom: 22, right: 48 },
  posSW: { bottom: 18, left: 52 },
  calloutOn: {
    shadowColor: Colors.accent,
    shadowOpacity: 0.7,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 0 },
    transform: [{ scale: 1.08 }],
  },
  callout: {
    position: 'absolute',
    backgroundColor: Colors.accent,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
  },
  calloutTxt: {
    color: Colors.bg,
    fontFamily: Fonts.sansBold,
    fontSize: 10,
    letterSpacing: 0.3,
  },
  callYou: { top: 52, right: 18 },
  callCircle: { top: 8, right: 24 },
  callKnown: { bottom: 8, right: 20 },
  callPlus: { bottom: 6, left: 20 },
  legendRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 14,
  },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  legendDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    borderWidth: 2,
  },
  legendTxt: {
    color: Colors.textMuted,
    fontFamily: Fonts.sansSemi,
    fontSize: 10,
  },
  pinRow: {
    flexDirection: 'row',
    gap: 8,
  },
  pin: {
    flex: 1,
    alignItems: 'center',
    gap: 3,
    paddingVertical: 6,
  },
  pinDot: {
    width: 14,
    height: 14,
    borderRadius: 7,
    borderWidth: 2,
    marginBottom: 2,
  },
  pinTitle: {
    color: Colors.text,
    fontFamily: Fonts.sansSemi,
    fontSize: 12,
  },
  pinLine: {
    color: Colors.textMuted,
    fontSize: 10,
    textAlign: 'center',
  },
  scene: {
    borderRadius: 16,
    borderWidth: 1,
    borderColor: 'rgba(214,180,119,0.22)',
    backgroundColor: 'rgba(255,255,255,0.04)',
    paddingVertical: 10,
    paddingHorizontal: 12,
    marginBottom: 8,
    alignItems: 'center',
  },
  sceneEasy: {
    borderColor: 'rgba(214,180,119,0.42)',
    backgroundColor: 'rgba(214,180,119,0.07)',
  },
  sceneHead: {
    alignItems: 'center',
    gap: 4,
    marginBottom: 6,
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
    minWidth: 100,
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
  tabIcon: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Colors.accentSoft,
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
