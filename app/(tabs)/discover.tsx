import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  Person,
  discoverPool,
  enrichPerson,
  getPerson,
  isConfidential,
  isGhostToSecond,
  personBridges,
} from '@/constants/mockData';
import { Ionicons } from '@expo/vector-icons';
import { Colors, Fonts, Radii, Spacing, Typography } from '@/constants/theme';
import { OrbitAvatar } from '@/components/OrbitAvatar';
import { IntroByPicker } from '@/components/IntroByPicker';
import { IntroNoteSheet } from '@/components/IntroNoteSheet';
import { ListSectionLabel, PersonListCard } from '@/components/PersonListCard';
import { ExpandSearch, HoldToConfirm } from '@/components/motionPrimitives';
import { SwipeActionRow } from '@/components/SwipeActionRow';
import { TabHeader } from '@/components/TabHeader';
import { rankDiscoverResults } from '@/lib/discoverRank';
import { locationStateAbbr } from '@/lib/usLocations';
import { ORBIT_LAYER_RING, orbitLayerTone } from '@/lib/orbitVisual';
import {
  allowsIntroRequests,
  allowsMakingIntros,
  askIntroToMessageTip,
  canMessagePerson,
  canRequestIntroTo,
  eligibleIntroBridges,
  pendingIntroAsk,
  pendingIntroAskMessage,
  shouldShowAskIntro,
} from '@/lib/introGate';
import { realProfession } from '@/lib/profileDisplay';
import { useApp } from '@/context/AppContext';
import DiscoverWeb from '@/components/web/DiscoverPage';
import { PremiumBackdrop } from '@/components/PremiumBackdrop';
import { useIsNarrowWeb } from '@/lib/useWebLayout';

const DISMISS_KEY = 'circle.discover.dismissed.v1';
const SWIPE_TIP_KEY = 'circle.discover.swipeTip.v3';

export default function DiscoverScreen() {
  const narrowWeb = useIsNarrowWeb();
  if (Platform.OS === 'web' && !narrowWeb) return <DiscoverWeb />;
  return <DiscoverNative />;
}

function bridgeFirstName(bridge: { id?: string; name: string }) {
  const mutual = bridge.id ? getPerson(bridge.id) : undefined;
  return mutual?.firstName || bridge.name.split(/\s+/)[0] || 'mutual';
}

function displayName(person: Person) {
  if (isGhostToSecond(person) || isConfidential(person)) return 'Confidential';
  return person.name;
}

function placeLine(person: Person) {
  if (person.showLocation === false) return null;
  return locationStateAbbr(person.location) || person.location || null;
}

function interestLine(person: Person) {
  const tags = (person.interests || []).filter(Boolean).slice(0, 2);
  return tags.length ? tags.join(', ') : null;
}

function subtitleFor(person: Person, bucket: 'circle' | 'known' | 'network') {
  const hidden = isGhostToSecond(person) || isConfidential(person);
  const profession = person.showProfession === false ? '' : realProfession(person.profession);
  const company = person.company?.trim() || '';
  const city = placeLine(person);
  const interests = interestLine(person);
  const workBits = [profession, company].filter(Boolean);
  const metaBits = [
    city,
    workBits.length ? workBits.join(' · ') : null,
    interests,
  ].filter(Boolean);
  const publicMeta = metaBits.join(' · ');
  if (hidden) return publicMeta || 'In your network';
  const bridges = personBridges(person);
  if (bucket === 'circle') {
    return publicMeta || 'In your Circle';
  }
  if (bucket === 'known') return publicMeta || 'Known';
  const via = bridges.length
    ? `via ${bridges.map((b) => `${bridgeFirstName(b)}’s Circle`).join(', ')}`
    : null;
  return [publicMeta, via].filter(Boolean).join(' · ') || 'In your network';
}

function isCircle(person: Person) {
  return person.degree === 1 && person.layer !== 'known';
}

function isKnown(person: Person) {
  return person.layer === 'known';
}

function DiscoverNative() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const {
    requestIntro,
    networkFirst,
    networkSecond,
    knownPeople,
    refreshNetwork,
    intros,
    notes,
    showToast,
    removeFromKnown,
  } = useApp();
  const [query, setQuery] = useState('');
  const [dismissed, setDismissed] = useState<string[]>([]);
  const [showSwipeTip, setShowSwipeTip] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);

  useFocusEffect(
    useCallback(() => {
      void refreshNetwork();
    }, [refreshNetwork])
  );

  useEffect(() => {
    void AsyncStorage.getItem(DISMISS_KEY).then((raw) => {
      if (!raw) return;
      try {
        const parsed = JSON.parse(raw) as string[];
        if (Array.isArray(parsed)) setDismissed(parsed);
      } catch {
        /* ignore */
      }
    });
    void AsyncStorage.getItem(SWIPE_TIP_KEY).then((raw) => {
      if (raw !== '1') setShowSwipeTip(true);
    });
  }, []);

  const dismissSwipeTip = () => {
    setShowSwipeTip(false);
    void AsyncStorage.setItem(SWIPE_TIP_KEY, '1');
  };

  const reach = useMemo(
    () => {
      void networkFirst;
      void networkSecond;
      void knownPeople;
      return discoverPool()
        .map(enrichPerson)
        .filter((p) => p.discoverable !== 'hidden')
        .filter((p) => !dismissed.includes(p.id))
        .filter((p) => p.id !== 'founder');
    },
    [networkFirst, networkSecond, knownPeople, dismissed]
  );

  const q = query.trim();
  const results = useMemo(() => {
    if (!q) return reach.slice(0, 48);
    return rankDiscoverResults(reach, q);
  }, [q, reach]);

  const circle = useMemo(() => results.filter(isCircle), [results]);
  const known = useMemo(() => results.filter(isKnown), [results]);
  const network = useMemo(
    () => results.filter((p) => !isCircle(p) && !isKnown(p)),
    [results]
  );

  const [openSections, setOpenSections] = useState({
    circle: true,
    known: true,
    network: true,
  });
  const toggleSection = (key: 'circle' | 'known' | 'network') => {
    setOpenSections((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const [introAsk, setIntroAsk] = useState<{
    person: Person;
    bridge?: { id?: string; name?: string };
  } | null>(null);

  const askForIntro = (p: Person, bridge?: { id?: string; name?: string }) => {
    if (p.layer === 'known') {
      router.push({ pathname: '/connect', params: { personId: p.id, intent: 'circle' } });
      return;
    }
    if (p.degree === 1) {
      router.push({ pathname: '/(tabs)', params: { focus: p.id } });
      return;
    }
    if (pendingIntroAsk(p.id, intros)) {
      showToast(pendingIntroAskMessage(pendingIntroAsk(p.id, intros), p.firstName || p.name), {
        tone: 'warm',
      });
      return;
    }
    if (!allowsIntroRequests(p)) {
      showToast(`${p.firstName || p.name} is not taking intro requests`, { tone: 'error' });
      return;
    }
    const chosen = bridge?.id ? getPerson(bridge.id) : undefined;
    if (chosen && !allowsMakingIntros(chosen)) {
      showToast(`${chosen.firstName || chosen.name} is not making introductions`, {
        tone: 'error',
      });
      return;
    }
    if (!eligibleIntroBridges(p, bridge?.id).length) {
      showToast('No one in your Circle can make this intro right now', { tone: 'error' });
      return;
    }
    if (!canRequestIntroTo(p.id, notes, intros)) {
      showToast('You can’t ask for an intro right now', { tone: 'error' });
      return;
    }
    setIntroAsk({ person: p, bridge });
  };

  const sendIntroAsk = (note: string) => {
    if (!introAsk) return;
    requestIntro(introAsk.person.id, note, introAsk.bridge);
    setIntroAsk(null);
    router.push('/(tabs)/introductions');
  };

  const openNote = (p: Person) => {
    router.push({
      pathname: '/pulse/[id]',
      params: { id: 'new', peerId: p.id },
    });
  };

  const openProfile = (p: Person) => {
    router.push(`/person/${p.id}`);
  };

  const askName =
    introAsk?.person.firstName ||
    introAsk?.person.name?.split(/\s+/)[0] ||
    'them';

  const [pickerFor, setPickerFor] = useState<string | null>(null);

  const renderCard = (person: Person, bucket: 'circle' | 'known' | 'network') => {
    const hidden = isGhostToSecond(person) || isConfidential(person);
    const pending = pendingIntroAsk(person.id, intros);
    const bridges = eligibleIntroBridges(person);
    const showAsk =
      shouldShowAskIntro(person.id, notes) &&
      allowsIntroRequests(person) &&
      (bridges.length > 0 || !!pending);
    const manyBridges = bridges.length > 1;
    const canMsg = canMessagePerson(person, intros, notes);
    const gateMsg = !canMsg && showAsk;

    let left:
      | { label: string; onPress: () => void; tone?: 'accent' | 'danger' | 'muted' }
      | null = null;
    let right:
      | { label: string; onPress: () => void; tone?: 'accent' | 'danger' | 'muted' }
      | null = null;
    let rightNode: React.ReactNode = null;
    let footer: React.ReactNode = null;

    if (bucket === 'circle') {
      left = { label: 'Message', onPress: () => openNote(person), tone: 'accent' };
      if (allowsMakingIntros(person)) {
        right = {
          label: 'Ask for intro',
          onPress: () => askForIntro(person),
          tone: 'accent',
        };
      }
    } else if (bucket === 'known') {
      left = {
        label: 'Connect',
        onPress: () => askForIntro(person),
        tone: 'accent',
      };
      rightNode = (
        <HoldToConfirm
          label="Hold to remove"
          holdingLabel="Hold…"
          doneLabel="Removed"
          onConfirm={() => {
            void removeFromKnown(person.id);
          }}
          durationMs={900}
          style={styles.holdRemove}
        />
      );
    } else {
      if (canMsg || gateMsg) {
        left = {
          label: 'Message',
          tone: gateMsg ? 'muted' : 'accent',
          onPress: () => {
            if (gateMsg) {
              showToast(askIntroToMessageTip(person.firstName || person.name), {
                tone: 'warm',
              });
              return;
            }
            openNote(person);
          },
        };
      }
      if (showAsk && !manyBridges) {
        right = {
          label: 'Ask for intro',
          tone: pending ? 'muted' : 'accent',
          onPress: () => {
            if (pending) {
              showToast(
                pendingIntroAskMessage(pending, person.firstName || person.name),
                { tone: 'warm' }
              );
              return;
            }
            askForIntro(person);
          },
        };
      }
      if (showAsk && manyBridges) {
        right = {
          label: 'Ask for intro',
          tone: 'accent',
          onPress: () => setPickerFor(person.id),
        };
      }
      if (pickerFor === person.id && showAsk && manyBridges) {
        footer = (
          <View style={{ marginTop: 10 }}>
            <IntroByPicker
              person={person}
              variant="primary"
              compact
              disabled={!!pending}
              onDisabledPress={() =>
                showToast(
                  pendingIntroAskMessage(pending, person.firstName || person.name)
                )
              }
              onRequest={(bridge) => {
                setPickerFor(null);
                askForIntro(person, bridge);
              }}
            />
          </View>
        );
      }
    }

    return (
      <SwipeActionRow
        key={person.id}
        left={left}
        right={right}
        rightNode={rightNode}
      >
        <PersonListCard
          avatar={
            <OrbitAvatar
              photo={person.photo}
              size={46}
              tone={orbitLayerTone(person)}
              hidden={hidden}
            />
          }
          title={displayName(person)}
          titleGhost={hidden}
          subtitle={subtitleFor(person, bucket)}
          footer={footer}
          onPress={() => openProfile(person)}
        />
      </SwipeActionRow>
    );
  };

  const empty = results.length === 0;

  return (
    <View style={{ flex: 1 }}>
      <KeyboardAvoidingView
        style={[styles.screen, { paddingTop: insets.top + 8 }]}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        keyboardVerticalOffset={8}
      >
        <PremiumBackdrop />
        <TabHeader
          title="Discover"
          right={
            <Pressable
              style={styles.helpBtn}
              onPress={() => {
                dismissSwipeTip();
                setHelpOpen(true);
              }}
              hitSlop={8}
              accessibilityLabel="How Discover works"
            >
              <Text style={styles.helpMark}>?</Text>
            </Pressable>
          }
        />

        {showSwipeTip && reach.length > 0 ? (
          <Pressable
            style={styles.swipeTip}
            onPress={dismissSwipeTip}
            accessibilityRole="button"
            accessibilityLabel="Dismiss swipe tip"
          >
            <View style={styles.swipeTipVisual}>
              <View style={styles.swipeTipLane}>
                <Ionicons name="chevron-back" size={12} color={Colors.accent} />
                <View style={styles.swipeTipBar} />
                <Ionicons name="chevron-forward" size={12} color={Colors.accent} />
              </View>
            </View>
            <View style={styles.swipeTipCopy}>
              <Text style={styles.swipeTipTitle}>Swipe a row for actions</Text>
              <Text style={styles.swipeTipBody}>
                Right · Message or Connect{'\n'}Left · Ask intro or Remove
              </Text>
            </View>
            <Text style={styles.swipeTipDismiss}>Got it</Text>
          </Pressable>
        ) : null}

        <ExpandSearch
          value={query}
          onChangeText={setQuery}
          placeholder="Name, place, or profession"
        />

        <ScrollView
          style={{ flex: 1 }}
          contentContainerStyle={{ paddingBottom: Math.max(insets.bottom, 16) + 100 }}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
        >
          {q && empty ? (
            <Text style={styles.empty}>Try another name, place, or profession.</Text>
          ) : (
            <>
              <ListSectionLabel
                title="In Circle"
                count={circle.length || undefined}
                open={openSections.circle}
                onToggle={() => toggleSection('circle')}
              />
              {openSections.circle ? (
                circle.length ? (
                  circle.map((p) => renderCard(p, 'circle'))
                ) : (
                  <View style={styles.emptyCard}>
                    <View style={styles.emptyHead}>
                      <View style={[styles.emptyIcon, styles.emptyIconCircle]}>
                        <Ionicons name="people" size={18} color={ORBIT_LAYER_RING.circle} />
                      </View>
                      <View style={styles.emptyCopy}>
                        <Text style={styles.emptyTitle}>Meet in person</Text>
                        <Text style={styles.emptySub}>Both scan or share a live phrase.</Text>
                      </View>
                    </View>
                    <View style={styles.emptySplit}>
                      <Pressable
                        style={({ pressed }) => [styles.emptySeg, pressed && styles.emptyPressed]}
                        onPress={() => router.push('/connect-qr')}
                        accessibilityRole="button"
                        accessibilityLabel="Add with QR"
                      >
                        <Ionicons name="qr-code-outline" size={17} color={Colors.text} />
                        <Text style={styles.emptySegTxt}>QR code</Text>
                      </Pressable>
                      <View style={styles.emptySegDivider} />
                      <Pressable
                        style={({ pressed }) => [styles.emptySeg, pressed && styles.emptyPressed]}
                        onPress={() => router.push('/connect-phrase')}
                        accessibilityRole="button"
                        accessibilityLabel="Add with phrase"
                      >
                        <Ionicons name="chatbubble-ellipses-outline" size={17} color={Colors.text} />
                        <Text style={styles.emptySegTxt}>Phrase</Text>
                      </Pressable>
                    </View>
                  </View>
                )
              ) : null}

              <ListSectionLabel
                title="Known"
                count={known.length || undefined}
                open={openSections.known}
                onToggle={() => toggleSection('known')}
              />
              {openSections.known ? (
                known.length ? (
                  known.map((p) => renderCard(p, 'known'))
                ) : (
                  <Pressable
                    style={({ pressed }) => [styles.emptyCard, pressed && styles.emptyPressed]}
                    onPress={() => router.push('/connect-contacts')}
                    accessibilityRole="button"
                    accessibilityLabel="Add from contacts"
                  >
                    <View style={styles.emptyHead}>
                      <View style={[styles.emptyIcon, styles.emptyIconKnown]}>
                        <Ionicons name="person-add" size={17} color={Colors.accent} />
                      </View>
                      <View style={styles.emptyCopy}>
                        <Text style={styles.emptyTitle}>Add from contacts</Text>
                        <Text style={styles.emptySub}>When you both add, you’re in Circle.</Text>
                      </View>
                      <Ionicons name="chevron-forward" size={18} color={Colors.textMuted} />
                    </View>
                  </Pressable>
                )
              ) : null}

              <ListSectionLabel
                title="In Network"
                count={network.length || undefined}
                open={openSections.network}
                onToggle={() => toggleSection('network')}
              />
              {openSections.network ? (
                network.length ? (
                  network.map((p) => renderCard(p, 'network'))
                ) : (
                  <View style={[styles.emptyCard, styles.emptyCardQuiet]}>
                    <View style={styles.emptyHead}>
                      <View style={styles.ghostStack}>
                        <View style={[styles.ghostDot, { left: 0 }]} />
                        <View style={[styles.ghostDot, { left: 12 }]} />
                        <View style={[styles.ghostDot, { left: 24 }]} />
                      </View>
                      <View style={styles.emptyCopy}>
                        <Text style={styles.emptyTitle}>Friends of friends</Text>
                        <Text style={styles.emptySub}>Shows up as your Circle grows.</Text>
                      </View>
                    </View>
                  </View>
                )
              ) : null}
            </>
          )}
        </ScrollView>
      </KeyboardAvoidingView>

      <Modal
        visible={helpOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setHelpOpen(false)}
      >
        <View style={styles.helpBackdrop}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setHelpOpen(false)} />
          <View style={styles.helpCard}>
            <Text style={styles.helpTitle}>Discover</Text>
            <Text style={styles.helpItem}>
              <Text style={styles.helpItemStrong}>In Circle</Text>
              {'  '}People you’re mutual with.
            </Text>
            <Text style={styles.helpItem}>
              <Text style={styles.helpItemStrong}>Known</Text>
              {'  '}You both added each other.
            </Text>
            <Text style={styles.helpItem}>
              <Text style={styles.helpItemStrong}>In Network</Text>
              {'  '}Friends of your Circle.
            </Text>
            <View style={styles.helpSwipeRow}>
              <Ionicons name="swap-horizontal" size={16} color={Colors.accent} />
              <Text style={styles.helpSwipeTxt}>
                Swipe right to message or connect. Swipe left to ask or remove.
              </Text>
            </View>
            <Pressable style={styles.helpDone} onPress={() => setHelpOpen(false)}>
              <Text style={styles.helpDoneTxt}>Got it</Text>
            </Pressable>
          </View>
        </View>
      </Modal>

      <IntroNoteSheet
        visible={!!introAsk}
        title={`Get introduced to ${askName}`}
        body="Add a short note, or send without one."
        placeholder="Optional note"
        confirmLabel="Send with note"
        skipLabel="Send without a note"
        requireNote
        onClose={() => setIntroAsk(null)}
        onConfirm={(note) => sendIntroAsk(note)}
        onSkip={() => sendIntroAsk('')}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: Colors.bg,
    paddingHorizontal: Spacing.lg,
  },
  helpBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: 'rgba(214,180,119,0.35)',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(214,180,119,0.08)',
  },
  helpMark: {
    color: Colors.accent,
    fontFamily: Fonts.sansSemi,
    fontSize: 15,
  },
  swipeTip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 12,
    paddingHorizontal: 12,
    marginBottom: 10,
    borderRadius: Radii.lg,
    borderWidth: 1,
    borderColor: 'rgba(214,180,119,0.28)',
    backgroundColor: 'rgba(214,180,119,0.08)',
  },
  swipeTipVisual: {
    width: 44,
    height: 36,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(214,180,119,0.12)',
  },
  swipeTipLane: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
  },
  swipeTipBar: {
    width: 18,
    height: 10,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: 'rgba(214,180,119,0.55)',
    backgroundColor: 'rgba(214,180,119,0.2)',
  },
  swipeTipCopy: { flex: 1, minWidth: 0 },
  swipeTipTitle: {
    color: Colors.text,
    fontFamily: Fonts.sansSemi,
    fontSize: 13,
  },
  swipeTipBody: {
    color: Colors.textSecondary,
    fontFamily: Fonts.sans,
    fontSize: 12,
    lineHeight: 17,
    marginTop: 2,
  },
  swipeTipDismiss: {
    color: Colors.accent,
    fontFamily: Fonts.sansSemi,
    fontSize: 12,
  },
  emptyCard: {
    marginTop: 2,
    marginBottom: 20,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: 'rgba(244,240,232,0.08)',
    backgroundColor: 'rgba(22,20,17,0.72)',
    overflow: 'hidden',
  },
  emptyCardQuiet: {
    backgroundColor: 'rgba(22,20,17,0.4)',
    borderStyle: 'dashed',
    borderColor: 'rgba(244,240,232,0.1)',
  },
  emptyPressed: { opacity: 0.75 },
  emptyHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingHorizontal: 16,
    paddingVertical: 16,
  },
  emptyIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
  },
  emptyIconCircle: {
    backgroundColor: 'rgba(52,211,153,0.1)',
    borderColor: 'rgba(52,211,153,0.35)',
  },
  emptyIconKnown: {
    backgroundColor: 'rgba(214,180,119,0.1)',
    borderColor: 'rgba(214,180,119,0.35)',
  },
  emptyCopy: { flex: 1, minWidth: 0, gap: 3 },
  emptyTitle: {
    color: Colors.text,
    fontFamily: Fonts.sansSemi,
    fontSize: 15,
    letterSpacing: -0.1,
  },
  emptySub: {
    color: Colors.textMuted,
    fontFamily: Fonts.sans,
    fontSize: 13,
    lineHeight: 18,
  },
  emptySplit: {
    flexDirection: 'row',
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'rgba(244,240,232,0.1)',
  },
  emptySeg: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 14,
  },
  emptySegDivider: {
    width: StyleSheet.hairlineWidth,
    backgroundColor: 'rgba(244,240,232,0.1)',
  },
  emptySegTxt: {
    color: Colors.text,
    fontFamily: Fonts.sansMedium,
    fontSize: 14,
  },
  ghostStack: {
    width: 40,
    height: 40,
    justifyContent: 'center',
  },
  ghostDot: {
    position: 'absolute',
    width: 18,
    height: 18,
    borderRadius: 9,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: ORBIT_LAYER_RING.known,
    backgroundColor: Colors.bg,
  },
  helpBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.62)',
    justifyContent: 'center',
    paddingHorizontal: 28,
  },
  helpCard: {
    backgroundColor: Colors.bgCard,
    borderRadius: Radii.xl,
    borderWidth: 1,
    borderColor: 'rgba(214,180,119,0.28)',
    paddingHorizontal: 20,
    paddingVertical: 22,
    gap: 10,
  },
  helpTitle: {
    color: Colors.text,
    fontFamily: Fonts.serifBold,
    fontSize: 22,
    letterSpacing: -0.3,
    marginBottom: 4,
  },
  helpItem: {
    color: Colors.textSecondary,
    fontFamily: Fonts.sans,
    fontSize: 14,
    lineHeight: 20,
  },
  helpItemStrong: {
    color: Colors.text,
    fontFamily: Fonts.sansSemi,
  },
  helpSwipeRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    marginTop: 6,
    paddingTop: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'rgba(244,240,232,0.12)',
  },
  helpSwipeTxt: {
    flex: 1,
    color: Colors.textSecondary,
    fontFamily: Fonts.sans,
    fontSize: 13,
    lineHeight: 19,
  },
  helpDone: {
    marginTop: 10,
    alignSelf: 'stretch',
    alignItems: 'center',
    backgroundColor: Colors.accent,
    borderRadius: Radii.full,
    paddingVertical: 12,
  },
  helpDoneTxt: {
    color: Colors.bg,
    fontFamily: Fonts.sansSemi,
    fontSize: 14,
  },
  holdRemove: {
    minHeight: 44,
    paddingHorizontal: 12,
    paddingVertical: 8,
    alignSelf: 'center',
    minWidth: 118,
  },
  empty: {
    ...Typography.bodySm,
    marginTop: 40,
    textAlign: 'center',
    color: Colors.textMuted,
  },
});
