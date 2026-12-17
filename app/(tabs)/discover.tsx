import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  KeyboardAvoidingView,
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
import { Colors, Fonts, Radii, Spacing, Typography } from '@/constants/theme';
import { OrbitAvatar } from '@/components/OrbitAvatar';
import { IntroByPicker } from '@/components/IntroByPicker';
import { IntroNoteSheet } from '@/components/IntroNoteSheet';
import { ListSectionLabel, PersonListCard } from '@/components/PersonListCard';
import { ExpandSearch, HoldToConfirm } from '@/components/motionPrimitives';
import { SwipeActionRow } from '@/components/SwipeActionRow';
import { Logo } from '@/components/Logo';
import { rankDiscoverResults } from '@/lib/discoverRank';
import { locationStateAbbr } from '@/lib/usLocations';
import { orbitLayerTone } from '@/lib/orbitVisual';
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
const FIRST_RUN_KEY = 'circle.discover.firstRunBanner.v1';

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
  const [showFirstRun, setShowFirstRun] = useState(false);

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
    void AsyncStorage.getItem(FIRST_RUN_KEY).then((raw) => {
      if (raw !== '1') setShowFirstRun(true);
    });
  }, []);

  const dismissFirstRun = () => {
    setShowFirstRun(false);
    void AsyncStorage.setItem(FIRST_RUN_KEY, '1');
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
        <View style={styles.header}>
          <Logo size={28} markOnly />
          <Text style={styles.title}>Discover</Text>
        </View>

        {showFirstRun && reach.length > 0 ? (
          <Pressable style={styles.firstRun} onPress={dismissFirstRun}>
            <Text style={styles.firstRunTxt}>
              Swipe right to Message or Connect · swipe left to Ask for intro or Remove.
            </Text>
            <Text style={styles.firstRunDismiss}>Got it</Text>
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
          {empty ? (
            <Text style={styles.empty}>
              {q ? 'Try another name, place, or profession.' : 'No one in reach yet.'}
            </Text>
          ) : (
            <>
              {circle.length ? (
                <>
                  <ListSectionLabel
                    title="In Circle"
                    count={circle.length}
                    open={openSections.circle}
                    onToggle={() => toggleSection('circle')}
                  />
                  {openSections.circle
                    ? circle.map((p) => renderCard(p, 'circle'))
                    : null}
                </>
              ) : null}
              {known.length ? (
                <>
                  <ListSectionLabel
                    title="Known"
                    count={known.length}
                    open={openSections.known}
                    onToggle={() => toggleSection('known')}
                  />
                  {openSections.known
                    ? known.map((p) => renderCard(p, 'known'))
                    : null}
                </>
              ) : null}
              {network.length ? (
                <>
                  <ListSectionLabel
                    title="In Network"
                    count={network.length}
                    open={openSections.network}
                    onToggle={() => toggleSection('network')}
                  />
                  {openSections.network
                    ? network.map((p) => renderCard(p, 'network'))
                    : null}
                </>
              ) : null}
            </>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
      <IntroNoteSheet
        visible={!!introAsk}
        title={`Get introduced to ${askName}`}
        body="Optional short note for your bridge — or send without one."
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
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 14,
  },
  title: {
    ...Typography.title,
  },
  firstRun: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 10,
    marginBottom: 8,
  },
  firstRunTxt: {
    flex: 1,
    ...Typography.bodySm,
    color: Colors.textSecondary,
  },
  firstRunDismiss: {
    color: Colors.accent,
    fontFamily: Fonts.sansSemi,
    fontSize: 13,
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
