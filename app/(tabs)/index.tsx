import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Animated,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { ForceNetworkGraph } from '@/components/ForceNetworkGraph';
import { ProfilePreview } from '@/components/ProfilePreview';
import { IntroNoteSheet } from '@/components/IntroNoteSheet';
import { Logo } from '@/components/Logo';
import { Avatar } from '@/components/ui';
import {
  Person,
  activeCircle,
  getPerson,
  initialsFromName,
  isIdentityHidden,
  privacyPublicLine,
  reachThroughCircle,
} from '@/constants/mockData';
import { Colors, Fonts, Spacing } from '@/constants/theme';
import { useApp } from '@/context/AppContext';
import CircleWeb from '@/components/web/CirclePage';
import { EmptyStateCoach } from '@/components/EmptyStateCoach';
import { FirstSessionQuest } from '@/components/FirstSessionQuest';
import { PremiumBackdrop } from '@/components/PremiumBackdrop';
import {
  allowsIntroRequests,
  allowsMakingIntros,
  canMessagePerson,
  canRequestIntroTo,
  hasEligibleIntroBridge,
  pendingIntroAsk,
  pendingIntroAskMessage,
  shouldShowAskIntro,
} from '@/lib/introGate';
import { personWorkLine } from '@/lib/profileDisplay';
import { useIsNarrowWeb } from '@/lib/useWebLayout';
import { hapticLight } from '@/lib/feedback';

const HELP_PULSE_KEY = 'circle.help.pulse.v1';
const NATIVE = Platform.OS !== 'web';

/** Room above the floating tab bar for orbit edge. */
const TAB_CLEARANCE = 96;
const HEADER_BLOCK = 52;

export default function CircleScreen() {
  const narrowWeb = useIsNarrowWeb();
  // Phone browsers get the mobile layout — desktop web keeps CircleWeb.
  if (Platform.OS === 'web' && !narrowWeb) return <CircleWeb />;
  return <CircleNative />;
}

function CircleNative() {
  const insets = useSafeAreaInsets();
  const { width: winW, height: winH } = useWindowDimensions();
  const router = useRouter();
  const params = useLocalSearchParams<{ focus?: string; celebrate?: string }>();
  const {
    unreadCount,
    pendingIntroCount,
    attentionCount,
    isSaved,
    rememberPerson,
    requestIntro,
    askHerToIntroduce,
    removeFromCircle,
    profile,
    demoMode,
    startTour,
    refreshNetwork,
    refreshNotes,
    networkFirst,
    networkSecond,
    intros,
    notes,
    showToast,
  } = useApp();
  const [focusId, setFocusId] = useState('me');
  const [preview, setPreview] = useState<Person | null>(null);
  const [celebrateId, setCelebrateId] = useState<string | null>(null);
  const [globeBox, setGlobeBox] = useState({ w: 0, h: 0 });
  const [pulseHelp, setPulseHelp] = useState(false);
  const [helpPulse] = useState(() => new Animated.Value(1));
  const [introAsk, setIntroAsk] = useState<{
    personId: string;
    personName: string;
    bridge?: { id?: string; name?: string };
    mode: 'request' | 'ask_her';
    bridgePerson?: Person;
    targetPerson?: Person;
  } | null>(null);

  useEffect(() => {
    let cancelled = false;
    void AsyncStorage.getItem(HELP_PULSE_KEY).then((v) => {
      if (!cancelled && v !== 'seen') setPulseHelp(true);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!pulseHelp) {
      helpPulse.stopAnimation();
      helpPulse.setValue(1);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(helpPulse, {
          toValue: 1.22,
          duration: 700,
          useNativeDriver: NATIVE,
        }),
        Animated.timing(helpPulse, {
          toValue: 1,
          duration: 700,
          useNativeDriver: NATIVE,
        }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [pulseHelp, helpPulse]);

  const openHelp = useCallback(() => {
    setPulseHelp(false);
    void AsyncStorage.setItem(HELP_PULSE_KEY, 'seen');
    startTour();
  }, [startTour]);

  const focusParam = Array.isArray(params.focus) ? params.focus[0] : params.focus;
  const celebrateParam = Array.isArray(params.celebrate) ? params.celebrate[0] : params.celebrate;
  const [seenFocusParam, setSeenFocusParam] = useState(focusParam);
  const [seenCelebrateParam, setSeenCelebrateParam] = useState(celebrateParam);

  // Discover "Ask …" lands here with ?focus=<personId> to center their orbit.
  if (focusParam !== seenFocusParam) {
    setSeenFocusParam(focusParam);
    if (focusParam && focusParam !== 'me' && getPerson(focusParam)) {
      setFocusId(focusParam);
      setPreview(null);
    }
  }

  // After connect-success: stay on your orbit and blip the new spoke.
  if (celebrateParam !== seenCelebrateParam) {
    setSeenCelebrateParam(celebrateParam);
    if (celebrateParam && celebrateParam !== 'me') {
      setFocusId('me');
      setPreview(null);
      setCelebrateId(celebrateParam);
    }
  }

  useEffect(() => {
    if (!celebrateParam || celebrateParam === 'me') return;
    const clear = setTimeout(() => setCelebrateId(null), 3800);
    return () => clearTimeout(clear);
  }, [celebrateParam]);

  // Fresh Circle / photos / Pulse state whenever you land on Orbit
  // (so Get introduced returns after a closed chat).
  useFocusEffect(
    useCallback(() => {
      void refreshNetwork();
      void refreshNotes();
    }, [refreshNetwork, refreshNotes])
  );

  const bottomClear = Math.max(insets.bottom, 8) + TAB_CLEARANCE;
  const globePadBottom = preview ? 0 : bottomClear - 48;
  // Size the orbit to the space left under the first-session cards.
  // A full-window height pushes You down onto the tab bar.
  const forceGraphW = globeBox.w > 0 ? globeBox.w : Math.floor(winW);
  const forceGraphH = Math.max(
    220,
    globeBox.h > 0
      ? globeBox.h - globePadBottom
      : Math.floor(winH - insets.top - HEADER_BLOCK - bottomClear + 8)
  );

  const reachCount = useMemo(
    () => {
      void demoMode;
      void networkFirst;
      void networkSecond;
      return activeCircle().length + reachThroughCircle().length;
    },
    [demoMode, networkFirst, networkSecond]
  );

  const statusLine = useMemo(() => {
    if (preview) {
      const introOk = intros.some(
        (i) =>
          (i.toId === preview.id || i.fromId === preview.id) &&
          (i.status === 'accepted' || i.status === 'channel_open')
      );
      if (isIdentityHidden(preview) && !introOk) {
        const line = privacyPublicLine(preview);
        return line !== 'Private' ? line : 'Confidential';
      }
      const role = personWorkLine(preview) || null;
      const first = preview.firstName;
      return role ? `${role} · ${first}` : first ? `Path · ${first}` : null;
    }
    if (focusId !== 'me') {
      const name = getPerson(focusId)?.firstName;
      return name ? `${name}'s circle · you` : null;
    }
    if (pendingIntroCount > 0) {
      return pendingIntroCount === 1
        ? '1 intro waiting'
        : `${pendingIntroCount} intros waiting`;
    }
    if (unreadCount > 0) {
      return unreadCount === 1 ? '1 new update' : `${unreadCount} new updates`;
    }
    if (reachCount > 0) {
      return reachCount === 1 ? '1 person in reach' : `${reachCount} people in reach`;
    }
    return null;
  }, [preview, focusId, pendingIntroCount, unreadCount, reachCount, intros]);

  const mePerson = useMemo<Person>(() => {
    const name = profile.name?.trim() || 'You';
    return {
      id: 'me',
      name,
      firstName: name.split(/\s+/)[0] || 'You',
      profession:
        [profile.profession, profile.company].filter((s) => s?.trim()).join(' · ') || 'Member',
      location: profile.location || '',
      interests: profile.interests || [],
      bio: '',
      degree: 0,
      color: '#FFFFFF',
      initials: (profile.orbitInitials || initialsFromName(name)).slice(0, 3).toUpperCase(),
      photo: profile.photo,
    };
  }, [profile]);

  return (
    <View style={[styles.screen, { paddingTop: insets.top + 2 }]}>
      <PremiumBackdrop />
      <View style={styles.header}>
        <View style={styles.headerBrand}>
          <Logo stacked size={38} />
          {statusLine ? <Text style={styles.status}>{statusLine}</Text> : null}
        </View>
        <View style={styles.topActions}>
          <Animated.View style={{ transform: [{ scale: helpPulse }] }}>
            <Pressable
              style={[styles.iconBtn, pulseHelp && styles.iconBtnPulse]}
              onPress={openHelp}
              hitSlop={8}
              accessibilityLabel="How Circle works"
            >
              <Text style={styles.tourMark}>?</Text>
            </Pressable>
          </Animated.View>
          <Pressable style={styles.bell} onPress={() => router.push('/notifications')}>
            <Ionicons name="notifications-outline" size={20} color={Colors.text} />
            {attentionCount > 0 ? (
              <View style={styles.dot}>
                <Text style={styles.dotText}>
                  {attentionCount > 9 ? '9+' : attentionCount}
                </Text>
              </View>
            ) : null}
          </Pressable>
          <Pressable onPress={() => router.push('/(tabs)/profile')}>
            <Avatar
              initials={initialsFromName(profile.name)}
              color={Colors.accent}
              size={34}
              photo={profile.photo}
            />
          </Pressable>
        </View>
      </View>

      {focusId === 'me' && !preview ? <FirstSessionQuest /> : null}
      {focusId === 'me' && !preview ? <EmptyStateCoach /> : null}

      <View
        style={[styles.globeArea, { paddingBottom: globePadBottom }]}
        onLayout={(e) => {
          const w = Math.floor(e.nativeEvent.layout.width);
          const h = Math.floor(e.nativeEvent.layout.height);
          setGlobeBox((prev) => (prev.w === w && prev.h === h ? prev : { w, h }));
        }}
      >
        <ForceNetworkGraph
          width={forceGraphW}
          height={forceGraphH}
          focusId={focusId}
          highlightId={celebrateId || preview?.id}
          celebrateId={celebrateId}
          mePerson={mePerson}
          onInvite={() => router.push('/connect')}
          onFocusPerson={(p) => {
            setPreview(null);
            setFocusId(p.id === 'me' || p.degree === 0 ? 'me' : p.id);
          }}
          onOpenProfile={(p) => setPreview(p)}
        />
      </View>

      {focusId === 'me' && !preview ? (
        <View
          style={[styles.legend, { bottom: Math.max(insets.bottom, 8) + 124 }]}
          pointerEvents="none"
        >
          <View style={styles.legendItem}>
            <View style={[styles.legendRing, { borderColor: '#34D399' }]} />
            <View style={styles.legendCopy}>
              <Text style={styles.legendTitle}>Circle</Text>
              <Text style={styles.legendSub}>Direct connection</Text>
            </View>
          </View>
          <View style={styles.legendSep} />
          <View style={styles.legendItem}>
            <View style={[styles.legendRing, styles.legendRingDashed]} />
            <View style={styles.legendCopy}>
              <Text style={styles.legendTitle}>Known</Text>
              <Text style={styles.legendSub}>Soft added</Text>
            </View>
          </View>
          <View style={styles.legendSep} />
          <View style={styles.legendItem}>
            <View style={[styles.legendRing, styles.legendRingYou]} />
            <View style={styles.legendCopy}>
              <Text style={styles.legendTitle}>You</Text>
              <Text style={styles.legendSub}>Your profile</Text>
            </View>
          </View>
        </View>
      ) : null}

      {preview ? (
        <View
          style={[styles.previewDock, { bottom: Math.max(insets.bottom, 8) + 100 }]}
          pointerEvents="box-none"
        >
          <ProfilePreview
            person={preview}
            saved={isSaved(preview.id)}
            canMessage={(() => {
              if (preview.id === 'me') return false;
              const introOk = intros.some(
                (i) =>
                  (i.toId === preview.id || i.fromId === preview.id) &&
                  (i.status === 'accepted' || i.status === 'channel_open')
              );
              if (isIdentityHidden(preview) && !introOk) return false;
              return canMessagePerson(preview, intros, notes);
            })()}
            canAskIntro={
              preview.degree === 1
                ? allowsMakingIntros(preview)
                : shouldShowAskIntro(preview.id, notes) &&
                  canRequestIntroTo(preview.id, notes, intros) &&
                  allowsIntroRequests(preview) &&
                  hasEligibleIntroBridge(
                    preview,
                    focusId !== 'me' ? focusId : preview.viaId
                  )
            }
            askPending={
              shouldShowAskIntro(preview.id, notes) &&
              !!pendingIntroAsk(preview.id, intros)
            }
            bottomInset={0}
            onClose={() => setPreview(null)}
            onView={() => {
              if (preview.id === 'me') router.push('/(tabs)/profile');
              else router.push(`/person/${preview.id}`);
              setPreview(null);
            }}
            onMessage={() => {
              router.push({
                pathname: '/pulse/[id]',
                params: { id: 'new', peerId: preview.id },
              });
              setPreview(null);
            }}
            onSave={() => {
              if (preview.id !== 'me') rememberPerson(preview.id);
            }}
            preferBridgeId={focusId !== 'me' ? focusId : preview.viaId}
            onAskPending={() => {
              hapticLight();
              const pending = pendingIntroAsk(preview.id, intros);
              showToast(pendingIntroAskMessage(pending, preview.firstName || preview.name));
            }}
            onIntro={(picked) => {
              // Known soft-add: stay on orbit / add flow — don't fake an intro.
              if (preview.layer === 'known') {
                setFocusId(preview.id);
                setPreview(null);
                return;
              }
              // Direct: drill into their circle to pick who to meet — blip their ring.
              if (preview.degree === 1) {
                const first = preview.firstName || preview.name.split(/\s+/)[0] || 'them';
                setFocusId(preview.id);
                setCelebrateId(preview.id);
                setTimeout(() => setCelebrateId(null), 2800);
                showToast(`Pick someone in ${first}'s circle`);
                setPreview(null);
                return;
              }
              if (pendingIntroAsk(preview.id, intros)) {
                showToast(
                  pendingIntroAskMessage(
                    pendingIntroAsk(preview.id, intros),
                    preview.firstName || preview.name
                  )
                );
                return;
              }
              const bridgeId =
                picked?.id || preview.viaId || (focusId !== 'me' ? focusId : undefined);
              const bridge = bridgeId ? getPerson(bridgeId) : undefined;
              const named = picked || (bridgeId
                ? { id: bridgeId, name: preview.via || bridge?.name || 'Mutual' }
                : undefined);
              const first = preview.firstName || preview.name.split(/\s+/)[0] || 'them';
              if (bridge && named && (named.id === focusId || named.id === preview.viaId)) {
                setIntroAsk({
                  personId: preview.id,
                  personName: first,
                  bridge: named,
                  mode: 'ask_her',
                  bridgePerson: bridge,
                  targetPerson: preview,
                });
              } else {
                setIntroAsk({
                  personId: preview.id,
                  personName: first,
                  bridge: named,
                  mode: 'request',
                });
              }
              setPreview(null);
            }}
            onRemove={() => {
              void (async () => {
                const ok = await removeFromCircle(preview.id);
                if (ok) setPreview(null);
              })();
            }}
            onAddToCircle={() => {
              router.push({
                pathname: '/connect',
                params: { personId: preview.id, intent: 'circle' },
              });
              setPreview(null);
            }}
          />
        </View>
      ) : null}

      <IntroNoteSheet
        visible={!!introAsk}
        title={`Get introduced to ${introAsk?.personName || 'them'}`}
        body="Optional short note for your bridge — or send without one."
        placeholder="e.g. Looking to learn about their work"
        confirmLabel="Send with note"
        skipLabel="Send without a note"
        requireNote
        onClose={() => setIntroAsk(null)}
        onConfirm={(note) => {
          if (!introAsk) return;
          if (introAsk.mode === 'ask_her' && introAsk.bridgePerson && introAsk.targetPerson) {
            void askHerToIntroduce(introAsk.bridgePerson, introAsk.targetPerson, note);
          } else {
            requestIntro(introAsk.personId, note, introAsk.bridge);
          }
          setIntroAsk(null);
          router.push('/(tabs)/introductions');
        }}
        onSkip={() => {
          if (!introAsk) return;
          if (introAsk.mode === 'ask_her' && introAsk.bridgePerson && introAsk.targetPerson) {
            void askHerToIntroduce(introAsk.bridgePerson, introAsk.targetPerson);
          } else {
            requestIntro(introAsk.personId, '', introAsk.bridge);
          }
          setIntroAsk(null);
          router.push('/(tabs)/introductions');
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.bg, paddingHorizontal: Spacing.sm },
  previewDock: {
    position: 'absolute',
    left: Spacing.sm,
    right: Spacing.sm,
    zIndex: 35,
  },
  header: {
    minHeight: 72,
    justifyContent: 'center',
    paddingHorizontal: 4,
    marginBottom: 4,
  },
  headerBrand: {
    alignItems: 'center',
    paddingHorizontal: 56,
  },
  topActions: {
    position: 'absolute',
    right: 4,
    top: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  iconBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(18,16,14,0.55)',
    borderWidth: 0,
  },
  iconBtnPulse: {
    borderWidth: 1,
    borderColor: 'rgba(214,180,119,0.55)',
    backgroundColor: 'rgba(214,180,119,0.16)',
  },
  tourMark: { color: Colors.accent, fontSize: 15, fontWeight: '700' },
  bell: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(18,16,14,0.55)',
    borderWidth: 0,
  },
  dot: {
    position: 'absolute',
    top: -2,
    right: -2,
    minWidth: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: Colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 3,
  },
  dotText: { color: Colors.bg, fontSize: 9, fontWeight: '700' },
  status: {
    color: Colors.textMuted,
    fontFamily: Fonts.sansMedium,
    fontSize: 12,
    letterSpacing: 0.2,
    marginTop: 8,
    textAlign: 'center',
  },
  globeArea: {
    flex: 1,
    justifyContent: 'flex-start',
    alignItems: 'stretch',
    overflow: 'visible',
    marginTop: 0,
  },
  legend: {
    position: 'absolute',
    alignSelf: 'center',
    left: 12,
    right: 12,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'nowrap',
    gap: 0,
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: 999,
    backgroundColor: 'rgba(12,11,10,0.86)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(244,240,232,0.14)',
  },
  legendItem: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minWidth: 0,
  },
  legendSep: {
    width: StyleSheet.hairlineWidth,
    alignSelf: 'stretch',
    marginVertical: 2,
    marginHorizontal: 6,
    backgroundColor: 'rgba(244,240,232,0.14)',
  },
  legendCopy: { flexShrink: 1, minWidth: 0 },
  legendRing: {
    width: 14,
    height: 14,
    borderRadius: 7,
    borderWidth: 2.2,
    backgroundColor: 'transparent',
  },
  legendRingDashed: {
    borderColor: '#77736D',
    borderStyle: 'dashed',
    borderWidth: 1.5,
  },
  legendRingYou: {
    borderColor: Colors.accent,
    shadowColor: Colors.accent,
    shadowOpacity: 0.75,
    shadowRadius: 5,
    shadowOffset: { width: 0, height: 0 },
  },
  legendTitle: {
    color: Colors.text,
    fontSize: 12,
    fontFamily: Fonts.sansSemi,
    letterSpacing: 0.1,
  },
  legendSub: {
    color: Colors.textMuted,
    fontSize: 10,
    fontFamily: Fonts.sans,
    marginTop: 1,
  },
});
