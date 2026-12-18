import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Platform,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { Glyph } from '@/components/Glyph';
import { PremiumBackdrop } from '@/components/PremiumBackdrop';
import { SkeletonHandoffButton } from '@/components/motionPrimitives';
import { TiltSlider } from '@/components/TiltSlider';
import { getPerson } from '@/constants/mockData';
import { Colors, Fonts, Radii, Spacing, Typography } from '@/constants/theme';
import { useApp } from '@/context/AppContext';
import { api, apiEnabled } from '@/lib/api';
import { getApiToken } from '@/lib/circleAuth';
import { appJoinUrl, pulseLinkShareMessage } from '@/lib/joinUrl';
import { ORBIT_LAYER_RING } from '@/lib/orbitVisual';

const CIRCLE_METHODS: {
  href: '/connect-phrase' | '/connect-qr';
  title: string;
  hint: string;
  icon: keyof typeof Ionicons.glyphMap;
}[] = [
  {
    href: '/connect-phrase',
    title: 'Phrase',
    hint: 'Say the same live words together',
    icon: 'text-outline',
  },
  {
    href: '/connect-qr',
    title: 'QR',
    hint: 'Scan in person',
    icon: 'qr-code-outline',
  },
];

export default function ConnectScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const web = Platform.OS === 'web';
  const params = useLocalSearchParams<{ personId?: string; intent?: string }>();
  const personId = Array.isArray(params.personId) ? params.personId[0] : params.personId;
  const intent = Array.isArray(params.intent) ? params.intent[0] : params.intent;
  const person = useMemo(() => (personId ? getPerson(personId) : undefined), [personId]);
  const forKnownUpgrade = !!person && (intent === 'circle' || person.layer === 'known');
  const firstName = person?.firstName || person?.name?.split(/\s+/)[0] || 'them';
  const {
    knownPeople,
    firstMutualLanded,
    demoMode,
    privacy,
    togglePrivacy,
    privacySaving,
    showToast,
  } = useApp();
  const promptKnown = !forKnownUpgrade && knownPeople.length === 0;
  const showCircleMethods = forKnownUpgrade || demoMode || firstMutualLanded;
  const [knownPulse] = useState(() => new Animated.Value(0));
  const [pulseMeta, setPulseMeta] = useState<{
    token: string | null;
    used: number;
    limit: number;
    spent: boolean;
  } | null>(null);
  const [pulseBusy, setPulseBusy] = useState(false);
  const [pulseSeats, setPulseSeats] = useState(5);
  const [refreshGlow] = useState(() => new Animated.Value(0));
  const [addedYouIds, setAddedYouIds] = useState<string[]>([]);
  const addedYouCount = useMemo(() => {
    const held = new Set(knownPeople.map((p) => p.id));
    return addedYouIds.filter((id) => !held.has(id)).length;
  }, [addedYouIds, knownPeople]);

  useFocusEffect(
    useCallback(() => {
      if (!apiEnabled || demoMode) return;
      let live = true;
      void (async () => {
        const token = (await getApiToken()) || undefined;
        if (!token) return;
        const res = await api.knownBy(token);
        if (live && res.ok && res.people) setAddedYouIds(res.people.map((p) => p.userId));
      })();
      return () => {
        live = false;
      };
    }, [demoMode])
  );

  useEffect(() => {
    if (!promptKnown) {
      knownPulse.stopAnimation();
      knownPulse.setValue(0);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(knownPulse, {
          toValue: 1,
          duration: 780,
          useNativeDriver: Platform.OS !== 'web',
        }),
        Animated.timing(knownPulse, {
          toValue: 0,
          duration: 780,
          useNativeDriver: Platform.OS !== 'web',
        }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [promptKnown, knownPulse]);

  const pulseSpent = !!pulseMeta?.spent || (!!pulseMeta && !pulseMeta.token);
  const seededSeats = React.useRef(false);
  useEffect(() => {
    if (seededSeats.current || !pulseMeta?.token || pulseMeta.spent) return;
    seededSeats.current = true;
    setPulseSeats(Math.min(5, Math.max(1, pulseMeta.limit || 5)));
  }, [pulseMeta]);

  useEffect(() => {
    if (!pulseSpent) {
      refreshGlow.stopAnimation();
      refreshGlow.setValue(0);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(refreshGlow, {
          toValue: 1,
          duration: 900,
          useNativeDriver: Platform.OS !== 'web',
        }),
        Animated.timing(refreshGlow, {
          toValue: 0,
          duration: 900,
          useNativeDriver: Platform.OS !== 'web',
        }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [pulseSpent, refreshGlow]);

  const applyPulseStatus = useCallback(
    (res: {
      ok: boolean;
      token?: string | null;
      used?: number;
      limit?: number;
      spent?: boolean;
    }) => {
      if (!res.ok) return;
      const limit = res.limit || 5;
      const used = res.used || 0;
      const token = res.token || null;
      const spent = res.spent === true || !token || used >= limit;
      setPulseMeta({ token, used: spent && !token ? limit : used, limit, spent });
    },
    []
  );

  const loadPulseLink = useCallback(async () => {
    if (!apiEnabled || !privacy.allowPulseLink) {
      setPulseMeta(null);
      return;
    }
    setPulseBusy(true);
    try {
      const token = await getApiToken();
      if (!token) return;
      const res = await api.pulseLink(token);
      applyPulseStatus(res);
    } finally {
      setPulseBusy(false);
    }
  }, [privacy.allowPulseLink, applyPulseStatus]);

  useEffect(() => {
    if (forKnownUpgrade) return;
    const t = setTimeout(() => void loadPulseLink(), 0);
    return () => clearTimeout(t);
  }, [forKnownUpgrade, loadPulseLink, privacySaving]);

  const pushCircle = (href: (typeof CIRCLE_METHODS)[number]['href']) => {
    if (personId) {
      router.push({ pathname: href, params: { personId, intent: 'circle' } });
    } else {
      router.push(href);
    }
  };

  const remintPulse = async () => {
    if (!apiEnabled) {
      showToast('Sign in to create a Pulse link.', { tone: 'error' });
      return;
    }
    setPulseBusy(true);
    try {
      if (!privacy.allowPulseLink) {
        togglePrivacy('allowPulseLink');
      }
      const token = await getApiToken();
      if (!token) {
        showToast('Sign in to refresh your Pulse link.', { tone: 'error' });
        return;
      }
      let res = await api.remintPulseLink(token, pulseSeats);
      for (let i = 0; i < 4 && !res.ok; i++) {
        await new Promise((r) => setTimeout(r, 400));
        res = await api.remintPulseLink(token, pulseSeats);
      }
      if (!res.ok || !res.token) {
        showToast(
          (!res.ok && res.error) || 'Couldn’t create a link. Try again.',
          { tone: 'error' }
        );
        return;
      }
      applyPulseStatus(res);
      showToast(
        `Link ready for ${pulseSeats} ${pulseSeats === 1 ? 'person' : 'people'}`,
        { tone: 'warm' }
      );
    } finally {
      setPulseBusy(false);
    }
  };

  const enableAndSharePulse = async () => {
    if (!apiEnabled) {
      showToast('Sign in to share a Pulse link.', { tone: 'error' });
      return;
    }
    if (pulseSpent) {
      showToast('This link is full. Refresh for a new one.', { tone: 'warm' });
      return;
    }
    setPulseBusy(true);
    try {
      if (!privacy.allowPulseLink) {
        togglePrivacy('allowPulseLink');
      }
      const token = await getApiToken();
      if (!token) {
        showToast('Sign in to share a Pulse link.', { tone: 'error' });
        return;
      }
      let res = await api.pulseLink(token);
      for (let i = 0; i < 4 && (!res.ok || !res.token); i++) {
        await new Promise((r) => setTimeout(r, 350));
        res = await api.pulseLink(token);
      }
      if (res.ok && (res.spent || !res.token)) {
        applyPulseStatus(res);
        showToast('This link is full. Refresh for a new one.', { tone: 'warm' });
        return;
      }
      if (!res.ok || !res.token) {
        showToast(
          (!res.ok && res.error) || 'Could not create a Pulse link. Try Privacy settings.',
          { tone: 'error' }
        );
        return;
      }
      applyPulseStatus(res);
      await Share.share({ message: pulseLinkShareMessage(res.token) });
    } catch (err) {
      const msg =
        err instanceof Error && err.message
          ? err.message
          : 'Could not open the share sheet.';
      showToast(msg, { tone: 'error' });
    } finally {
      setPulseBusy(false);
    }
  };

  return (
    <View style={styles.screen}>
      <PremiumBackdrop />
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{
          paddingTop: insets.top + 12,
          paddingBottom: insets.bottom + 48,
          paddingHorizontal: web ? 32 : Spacing.lg,
        }}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.headRow}>
          <Text style={styles.title}>
            {forKnownUpgrade ? `Add ${firstName}` : 'Add someone'}
          </Text>
          <Pressable style={styles.close} onPress={() => router.back()} hitSlop={12}>
            <Glyph name="close" size={18} color={Colors.textMuted} />
          </Pressable>
        </View>
        <Text style={styles.subtitle}>
          {forKnownUpgrade
            ? `If ${firstName} also has you in Known, you’re both in Circle. Or connect in person with phrase or QR.`
            : 'Three ways to connect.'}
        </Text>

        {!forKnownUpgrade ? (
          <PathCard
            tone="known"
            icon="people-outline"
            eyebrow="Known"
            title="Add from contacts"
            body="People you already know. When they add you back, you’re in Circle."
            glow={promptKnown}
            pulse={knownPulse}
            cta="Open contacts"
            badge={addedYouCount}
            onPress={() =>
              router.push({
                pathname: '/connect-contacts',
                params: personId ? { intent: 'know', personId } : { intent: 'know' },
              })
            }
          />
        ) : null}

        {showCircleMethods ? (
          <View style={styles.circleBlock}>
            <PathCard
              tone="circle"
              icon="planet-outline"
              eyebrow="Circle"
              title={forKnownUpgrade ? `Connect with ${firstName}` : 'Add to Circle'}
              body="Meeting in person? Swap a phrase or scan a QR."
              footer={
                <View style={styles.circleMethods}>
                  {CIRCLE_METHODS.map((m) => (
                    <Pressable
                      key={m.href}
                      onPress={() => pushCircle(m.href)}
                      style={({ pressed }) => [styles.methodChip, pressed && { opacity: 0.88 }]}
                    >
                      <Ionicons name={m.icon} size={16} color={ORBIT_LAYER_RING.circle} />
                      <View style={{ flex: 1 }}>
                        <Text style={styles.methodTitle}>{m.title}</Text>
                        <Text style={styles.methodHint}>{m.hint}</Text>
                      </View>
                      <Ionicons name="chevron-forward" size={15} color={Colors.textMuted} />
                    </Pressable>
                  ))}
                </View>
              }
            />
          </View>
        ) : !forKnownUpgrade ? (
          <PathCard
            tone="circle"
            icon="planet-outline"
            eyebrow="Circle"
            title="Add to Circle"
            body="After your first mutual Known, phrase and QR unlock for in-person connects."
            muted
          />
        ) : null}

        {!forKnownUpgrade ? (
          <PathCard
            tone="pulse"
            icon="link-outline"
            eyebrow="Pulse link"
            title="Share a Pulse link"
            body="Let people message you without an intro. Your open topics apply."
            footer={
              <View style={styles.pulseFooter}>
                {privacy.allowPulseLink && pulseMeta?.token && !pulseSpent ? (
                  <>
                    <View style={styles.pulseRow}>
                      <View style={styles.pulseCount}>
                        <Text style={styles.pulseCountTxt}>
                          {pulseMeta.used}/{pulseMeta.limit}
                        </Text>
                      </View>
                      <Text style={styles.pulseMeta} numberOfLines={1}>
                        {appJoinUrl(pulseMeta.token || '')}
                      </Text>
                    </View>
                    <SkeletonHandoffButton
                      title={pulseBusy ? 'Opening…' : 'Share link'}
                      onPress={() => void enableAndSharePulse()}
                      disabled={pulseBusy}
                    />
                  </>
                ) : null}

                <View
                  style={[
                    styles.seatBlock,
                    privacy.allowPulseLink && pulseMeta?.token && !pulseSpent && styles.seatBlockSplit,
                  ]}
                >
                  <View style={styles.seatHead}>
                    <Text style={styles.seatLabel}>
                      {pulseSpent ? 'Link full. Make a new one' : 'People per link'}
                    </Text>
                    <Text style={styles.seatValue}>
                      {pulseSeats} {pulseSeats === 1 ? 'person' : 'people'}
                    </Text>
                  </View>
                  <TiltSlider
                    value={pulseSeats}
                    min={1}
                    max={5}
                    onChange={setPulseSeats}
                    disabled={pulseBusy || privacySaving}
                    accessibilityLabel="People per Pulse link"
                  />
                  <Animated.View
                    style={
                      pulseSpent
                        ? {
                            opacity: refreshGlow.interpolate({
                              inputRange: [0, 1],
                              outputRange: [0.8, 1],
                            }),
                            transform: [
                              {
                                scale: refreshGlow.interpolate({
                                  inputRange: [0, 1],
                                  outputRange: [1, 1.02],
                                }),
                              },
                            ],
                          }
                        : undefined
                    }
                  >
                    <Pressable
                      onPress={() => void remintPulse()}
                      disabled={pulseBusy || privacySaving}
                      style={({ pressed }) => [
                        styles.generateBtn,
                        privacy.allowPulseLink &&
                          pulseMeta?.token &&
                          !pulseSpent &&
                          styles.generateBtnGhost,
                        pressed && { opacity: 0.88 },
                        (pulseBusy || privacySaving) && { opacity: 0.55 },
                      ]}
                      accessibilityRole="button"
                      accessibilityLabel="Generate Pulse link"
                    >
                      <Ionicons
                        name="sparkles-outline"
                        size={16}
                        color={
                          privacy.allowPulseLink && pulseMeta?.token && !pulseSpent
                            ? Colors.accent
                            : Colors.bg
                        }
                      />
                      <Text
                        style={[
                          styles.generateTxt,
                          privacy.allowPulseLink &&
                            pulseMeta?.token &&
                            !pulseSpent &&
                            styles.generateTxtGhost,
                        ]}
                      >
                        {pulseBusy
                          ? 'Generating…'
                          : privacy.allowPulseLink && pulseMeta?.token && !pulseSpent
                            ? 'Generate new link'
                            : 'Generate link'}
                      </Text>
                    </Pressable>
                  </Animated.View>
                </View>
                {pulseBusy && !pulseMeta ? (
                  <ActivityIndicator size="small" color={Colors.accent} style={{ marginTop: 8 }} />
                ) : null}
              </View>
            }
          />
        ) : null}
      </ScrollView>
    </View>
  );
}

function PathCard({
  tone,
  icon,
  eyebrow,
  title,
  body,
  footer,
  cta,
  onPress,
  glow,
  pulse,
  muted,
  badge,
}: {
  badge?: number;
  tone: 'known' | 'circle' | 'pulse';
  icon: keyof typeof Ionicons.glyphMap;
  eyebrow: string;
  title: string;
  body: string;
  footer?: React.ReactNode;
  cta?: string;
  onPress?: () => void;
  glow?: boolean;
  pulse?: Animated.Value;
  muted?: boolean;
}) {
  const accent =
    tone === 'circle'
      ? ORBIT_LAYER_RING.circle
      : tone === 'pulse'
        ? Colors.cyan
        : Colors.accent;
  return (
    <View style={[styles.card, muted && styles.cardMuted]}>
      {glow && pulse ? <GlowRing pulse={pulse} /> : null}
      <View style={styles.cardTop}>
        <View style={[styles.cardIcon, { backgroundColor: accent + '18' }]}>
          <Ionicons name={icon} size={20} color={accent} />
        </View>
        <Text style={[styles.cardEyebrow, { color: accent }]}>{eyebrow}</Text>
      </View>
      <Text style={styles.cardTitle}>{title}</Text>
      <Text style={styles.cardBody}>{body}</Text>
      {cta && onPress ? (
        <Pressable
          onPress={onPress}
          style={({ pressed }) => [styles.cardCta, { borderColor: accent + '66' }, pressed && { opacity: 0.88 }]}
        >
          <Text style={[styles.cardCtaTxt, { color: accent }]}>{cta}</Text>
          {badge ? (
            <View
              style={styles.ctaBadge}
              accessibilityLabel={`${badge} ${badge === 1 ? 'person' : 'people'} added you`}
            >
              <Text style={styles.ctaBadgeTxt}>{badge > 99 ? '99+' : String(badge)}</Text>
            </View>
          ) : null}
          <Ionicons name="arrow-forward" size={16} color={accent} />
        </Pressable>
      ) : null}
      {footer}
    </View>
  );
}

function GlowRing({ pulse }: { pulse: Animated.Value }) {
  return (
    <Animated.View
      pointerEvents="none"
      style={[
        styles.cardGlow,
        {
          opacity: pulse.interpolate({
            inputRange: [0, 1],
            outputRange: [0.35, 0.85],
          }),
          transform: [
            {
              scale: pulse.interpolate({
                inputRange: [0, 1],
                outputRange: [1, 1.015],
              }),
            },
          ],
        },
      ]}
    />
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.bg },
  headRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  close: { padding: 8, marginRight: -8 },
  title: {
    ...Typography.hero,
    fontSize: 32,
    letterSpacing: -0.7,
  },
  subtitle: {
    color: Colors.textSecondary,
    fontFamily: Fonts.sans,
    fontSize: 15,
    lineHeight: 22,
    marginTop: 6,
    marginBottom: 18,
    maxWidth: 360,
  },
  circleBlock: { marginBottom: 0 },
  card: {
    marginBottom: 14,
    padding: 18,
    borderRadius: Radii.xl,
    backgroundColor: Colors.bgCard,
    borderWidth: 1,
    borderColor: 'rgba(244,240,232,0.08)',
    overflow: 'hidden',
  },
  cardMuted: { opacity: 0.62 },
  cardGlow: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    borderRadius: Radii.xl,
    borderWidth: 1.5,
    borderColor: Colors.accent,
    backgroundColor: 'rgba(214,180,119,0.08)',
  },
  cardTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 12,
  },
  cardIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardEyebrow: {
    fontFamily: Fonts.sansSemi,
    fontSize: 11,
    letterSpacing: 0.5,
    textTransform: 'uppercase',
  },
  cardTitle: {
    color: Colors.text,
    fontFamily: Fonts.sansSemi,
    fontSize: 20,
    letterSpacing: -0.3,
    marginBottom: 8,
  },
  cardBody: {
    color: Colors.textSecondary,
    fontFamily: Fonts.sans,
    fontSize: 14,
    lineHeight: 21,
    marginBottom: 14,
  },
  cardCta: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: Radii.full,
    borderWidth: 1.5,
  },
  cardCtaTxt: {
    fontFamily: Fonts.sansSemi,
    fontSize: 14,
  },
  ctaBadge: {
    minWidth: 20,
    height: 20,
    paddingHorizontal: 6,
    borderRadius: 10,
    backgroundColor: '#E5484D',
    alignItems: 'center',
    justifyContent: 'center',
  },
  ctaBadgeTxt: {
    color: '#FFFFFF',
    fontFamily: Fonts.sansBold,
    fontSize: 11,
  },
  circleMethods: { gap: 8 },
  methodChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 12,
    paddingHorizontal: 12,
    borderRadius: Radii.lg,
    backgroundColor: 'rgba(52,211,153,0.06)',
    borderWidth: 1,
    borderColor: 'rgba(52,211,153,0.16)',
  },
  methodTitle: {
    color: Colors.text,
    fontFamily: Fonts.sansSemi,
    fontSize: 15,
  },
  methodHint: {
    color: Colors.textMuted,
    fontFamily: Fonts.sans,
    fontSize: 12,
    marginTop: 2,
  },
  pulseFooter: { gap: 10 },
  seatBlock: { gap: 8 },
  seatBlockSplit: {
    marginTop: 6,
    paddingTop: 14,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'rgba(244,240,232,0.1)',
  },
  seatHead: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
  },
  seatLabel: {
    color: Colors.textSecondary,
    fontFamily: Fonts.sansMedium,
    fontSize: 13,
  },
  seatValue: {
    color: Colors.accent,
    fontFamily: Fonts.sansSemi,
    fontSize: 13,
  },
  generateBtn: {
    marginTop: 4,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 13,
    borderRadius: Radii.full,
    backgroundColor: Colors.accent,
  },
  generateBtnGhost: {
    backgroundColor: 'transparent',
    borderWidth: 1,
    borderColor: 'rgba(214,180,119,0.4)',
  },
  generateTxt: {
    color: Colors.bg,
    fontFamily: Fonts.sansSemi,
    fontSize: 14,
  },
  generateTxtGhost: { color: Colors.accent },
  pulseRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  pulseCount: {
    minWidth: 44,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: Radii.full,
    backgroundColor: 'rgba(126,184,201,0.16)',
    borderWidth: 1,
    borderColor: 'rgba(126,184,201,0.4)',
    alignItems: 'center',
  },
  pulseCountSpent: {
    backgroundColor: 'rgba(244,240,232,0.06)',
    borderColor: 'rgba(244,240,232,0.14)',
  },
  pulseCountTxt: {
    color: Colors.cyan,
    fontFamily: Fonts.sansBold,
    fontSize: 13,
    letterSpacing: 0.2,
  },
  pulseCountTxtSpent: {
    color: Colors.textMuted,
  },
  pulseMeta: {
    flex: 1,
    color: Colors.textMuted,
    fontFamily: Fonts.sans,
    fontSize: 12,
    lineHeight: 16,
  },
  pulseMetaSpent: {
    color: Colors.textSecondary,
  },
  refreshWrap: {
    borderRadius: Radii.full,
    borderWidth: 1.5,
    borderColor: 'transparent',
    alignSelf: 'flex-start',
  },
  refreshWrapGlow: {
    borderColor: 'rgba(214,180,119,0.7)',
  },
  refreshBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: Radii.full,
  },
  refreshBtnGlow: {
    backgroundColor: 'rgba(214,180,119,0.12)',
  },
  refreshTxt: {
    color: Colors.textMuted,
    fontFamily: Fonts.sansSemi,
    fontSize: 13,
  },
  refreshTxtGlow: {
    color: Colors.accent,
  },
});
