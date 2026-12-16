import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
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
import { ListCta, ListSectionLabel, PersonListCard } from '@/components/PersonListCard';
import { Logo } from '@/components/Logo';
import { rankDiscoverResults } from '@/lib/discoverRank';
import { locationStateAbbr } from '@/lib/usLocations';
import { orbitLayerTone } from '@/lib/orbitVisual';
import {
  allowsIntroRequests,
  allowsMakingIntros,
  canMessagePerson,
  canRequestIntroTo,
  eligibleIntroBridges,
  pendingIntroAsk,
  pendingIntroAskMessage,
  shouldShowAskIntro,
} from '@/lib/introGate';
import { personWorkLine } from '@/lib/profileDisplay';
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

function roleLine(person: Person) {
  return personWorkLine(person) || null;
}

function placeLine(person: Person) {
  if (person.showLocation === false) return null;
  return locationStateAbbr(person.location) || person.location || null;
}

function subtitleFor(person: Person, bucket: 'circle' | 'known' | 'network') {
  const hidden = isGhostToSecond(person) || isConfidential(person);
  const publicMeta = [roleLine(person), placeLine(person)].filter(Boolean).join(' · ');
  if (hidden) return publicMeta || 'In your network';
  const bridges = personBridges(person);
  if (bucket === 'circle') {
    return publicMeta || 'In your Circle';
  }
  if (bucket === 'known') return publicMeta || 'Known';
  const via = bridges.length
    ? `via ${bridges.map((b) => bridgeFirstName(b)).join(', ')}`
    : null;
  return [roleLine(person), via || placeLine(person)].filter(Boolean).join(' · ') || 'In your network';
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
    refreshNetwork,
    intros,
    notes,
    showToast,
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
      return discoverPool()
        .map(enrichPerson)
        .filter((p) => p.discoverable !== 'hidden')
        .filter((p) => !dismissed.includes(p.id))
        .filter((p) => p.id !== 'founder');
    },
    [networkFirst, networkSecond, dismissed]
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
      showToast(pendingIntroAskMessage(pendingIntroAsk(p.id, intros), p.firstName || p.name));
      return;
    }
    if (!allowsIntroRequests(p)) {
      showToast(`${p.firstName || p.name} is not taking intro requests`);
      return;
    }
    const chosen = bridge?.id ? getPerson(bridge.id) : undefined;
    if (chosen && !allowsMakingIntros(chosen)) {
      showToast(`${chosen.firstName || chosen.name} is not making introductions`);
      return;
    }
    if (!eligibleIntroBridges(p, bridge?.id).length) {
      showToast('No one in your Circle can make this intro right now');
      return;
    }
    if (!canRequestIntroTo(p.id, notes, intros)) {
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

  const renderCard = (person: Person, bucket: 'circle' | 'known' | 'network') => {
    const hidden = isGhostToSecond(person) || isConfidential(person);
    const pending = pendingIntroAsk(person.id, intros);
    const bridges = eligibleIntroBridges(person);
    const showAsk =
      shouldShowAskIntro(person.id, notes) &&
      allowsIntroRequests(person) &&
      (bridges.length > 0 || !!pending);
    const manyBridges = bridges.length > 1;

    let right: React.ReactNode = null;
    let footer: React.ReactNode = null;
    if (bucket === 'circle') {
      right = (
        <>
          <ListCta
            title="Message"
            variant="outline"
            onPress={() => openNote(person)}
          />
          {allowsMakingIntros(person) ? (
            <ListCta
              title="Ask for intro"
              onPress={() => askForIntro(person)}
            />
          ) : null}
        </>
      );
    } else if (bucket === 'known') {
      right = (
        <ListCta title="Connect" onPress={() => askForIntro(person)} />
      );
    } else {
      right = (
        <>
          {canMessagePerson(person, intros, notes) ? (
            <ListCta
              title="Message"
              variant="outline"
              onPress={() => openNote(person)}
            />
          ) : null}
          {showAsk && !manyBridges ? (
            <ListCta
              title="Ask for intro"
              disabled={!!pending}
              onPress={() => {
                if (pending) {
                  showToast(
                    pendingIntroAskMessage(pending, person.firstName || person.name)
                  );
                  return;
                }
                askForIntro(person);
              }}
            />
          ) : null}
        </>
      );
      if (showAsk && manyBridges) {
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
              onRequest={(bridge) => askForIntro(person, bridge)}
            />
          </View>
        );
      }
    }

    return (
      <PersonListCard
        key={person.id}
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
        right={right}
        footer={footer}
        onPress={() => openProfile(person)}
      />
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
            <Text style={styles.firstRunTxt}>Search by name, place, or profession.</Text>
            <Text style={styles.firstRunDismiss}>Got it</Text>
          </Pressable>
        ) : null}

        <View style={styles.search}>
          <Ionicons name="search" size={17} color={Colors.textMuted} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="Name, place, or profession"
            placeholderTextColor={Colors.textMuted}
            style={styles.searchInput}
            returnKeyType="search"
            clearButtonMode="never"
            maxLength={40}
            autoCorrect={false}
            autoCapitalize="words"
          />
          {q ? (
            <Pressable onPress={() => setQuery('')} hitSlop={10} accessibilityLabel="Clear search">
              <Ionicons name="close-circle" size={18} color={Colors.textMuted} />
            </Pressable>
          ) : null}
        </View>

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
                  <ListSectionLabel title="In Circle" />
                  {circle.map((p) => renderCard(p, 'circle'))}
                </>
              ) : null}
              {known.length ? (
                <>
                  <ListSectionLabel title="Known" />
                  {known.map((p) => renderCard(p, 'known'))}
                </>
              ) : null}
              {network.length ? (
                <>
                  <ListSectionLabel title="In Network" />
                  {network.map((p) => renderCard(p, 'network'))}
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
        placeholder="e.g. Looking to learn about their work"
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
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: Colors.bgElevated,
    borderRadius: Radii.full,
    borderWidth: 1,
    borderColor: Colors.borderStrong,
    paddingHorizontal: 14,
    paddingVertical: 4,
    minHeight: 48,
    marginBottom: 8,
  },
  searchInput: {
    flex: 1,
    color: Colors.text,
    fontFamily: Fonts.sans,
    fontSize: 16,
    lineHeight: 22,
    paddingVertical: 10,
  },
  empty: {
    ...Typography.bodySm,
    marginTop: 40,
    textAlign: 'center',
    color: Colors.textMuted,
  },
});
