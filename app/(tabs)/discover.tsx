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
  privacyPublicLine,
} from '@/constants/mockData';
import { Colors, Fonts, Radii, Spacing, Typography } from '@/constants/theme';
import { OrbitAvatar } from '@/components/OrbitAvatar';
import { IntroByPicker } from '@/components/IntroByPicker';
import { IntroNoteSheet } from '@/components/IntroNoteSheet';
import { rankDiscoverResults } from '@/lib/discoverRank';
import { locationStateAbbr } from '@/lib/usLocations';
import { orbitLayerTone } from '@/lib/orbitVisual';
import {
  canMessagePerson,
  canRequestIntroTo,
  hasActiveMessageLink,
  pendingIntroAsk,
  pendingIntroAskMessage,
  shouldShowAskIntro,
} from '@/lib/introGate';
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
  if (isGhostToSecond(person) || isConfidential(person)) {
    const line = privacyPublicLine(person);
    return line === 'Private' ? null : line;
  }
  if (person.showProfession === false) return null;
  const role = (person.profession || '').trim();
  if (!role || /^member$/i.test(role)) return null;
  return role;
}

function placeLine(person: Person) {
  if (isGhostToSecond(person) || isConfidential(person)) return null;
  if (person.showLocation === false) return null;
  return locationStateAbbr(person.location) || person.location || null;
}

function pathLine(person: Person) {
  const bridges = personBridges(person);
  if (person.layer === 'known') return 'Known';
  if (person.degree === 1) return 'In your Circle';
  if (bridges.length) {
    return `Via ${bridges.map((b) => bridgeFirstName(b)).join(', ')}`;
  }
  return 'In reach';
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
    () =>
      discoverPool()
        .map(enrichPerson)
        .filter((p) => p.discoverable !== 'hidden')
        .filter((p) => !dismissed.includes(p.id))
        .filter((p) => p.id !== 'founder'),
    [networkFirst, networkSecond, dismissed]
  );

  const q = query.trim();
  const results = useMemo(() => {
    if (!q) return reach.slice(0, 24);
    return rankDiscoverResults(reach, q);
  }, [q, reach]);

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
    if (isGhostToSecond(p)) return;
    router.push(`/person/${p.id}`);
  };

  const canMessage = (p: Person) => canMessagePerson(p, intros, notes);

  const askName =
    introAsk?.person.firstName ||
    introAsk?.person.name?.split(/\s+/)[0] ||
    'them';

  return (
    <View style={{ flex: 1 }}>
    <KeyboardAvoidingView
      style={[styles.screen, { paddingTop: insets.top + 8 }]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      keyboardVerticalOffset={8}
    >
      <PremiumBackdrop />
      <Text style={styles.title}>Discover</Text>
      <Text style={styles.subtitle}>
        {reach.length
          ? 'People you can reach through your Circle'
          : 'Connect people to search here'}
      </Text>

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

      <Text style={styles.count}>
        {q
          ? results.length === 0
            ? `No matches for “${q}”`
            : `${results.length} match${results.length === 1 ? '' : 'es'}`
          : results.length
            ? `${results.length} in reach`
            : ''}
      </Text>

      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ paddingBottom: Math.max(insets.bottom, 16) + 100 }}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
      >
        {results.length === 0 ? (
          <Text style={styles.empty}>
            {q ? 'Try another name, place, or profession.' : 'No one in reach yet.'}
          </Text>
        ) : (
          results.map((person, index) => {
            const hidden = isGhostToSecond(person) || isConfidential(person);
            const isDirect = person.degree === 1 && person.layer !== 'known';
            const role = roleLine(person);
            const place = placeLine(person);
            const meta = [role, place].filter(Boolean).join(' · ');
            const path = pathLine(person);

            return (
              <Pressable
                key={person.id}
                style={[styles.row, index === results.length - 1 && styles.rowLast]}
                onPress={() => openProfile(person)}
              >
                <OrbitAvatar
                  photo={person.photo}
                  size={46}
                  tone={orbitLayerTone(person)}
                  hidden={hidden}
                />
                <View style={styles.rowBody}>
                  <Text style={[styles.name, hidden && styles.nameGhost]} numberOfLines={1}>
                    {displayName(person)}
                  </Text>
                  {meta ? (
                    <Text style={styles.meta} numberOfLines={1}>
                      {meta}
                    </Text>
                  ) : null}
                  <Text style={styles.path} numberOfLines={1}>
                    {path}
                  </Text>

                  {isDirect ? (
                    <View style={styles.actions}>
                      {canMessage(person) ? (
                        <Pressable
                          style={styles.primary}
                          onPress={(e) => {
                            e.stopPropagation?.();
                            openNote(person);
                          }}
                        >
                          <Text style={styles.primaryTxt}>Message</Text>
                        </Pressable>
                      ) : null}
                      <Pressable
                        style={styles.secondary}
                        onPress={(e) => {
                          e.stopPropagation?.();
                          askForIntro(person);
                        }}
                      >
                        <Text style={styles.secondaryTxt}>Ask intro</Text>
                      </Pressable>
                    </View>
                  ) : (
                    <View style={styles.actionsCol}>
                      {canMessage(person) && !hidden ? (
                        <Pressable
                          style={styles.primary}
                          onPress={(e) => {
                            e.stopPropagation?.();
                            openNote(person);
                          }}
                        >
                          <Text style={styles.primaryTxt}>Message</Text>
                        </Pressable>
                      ) : null}
                      {shouldShowAskIntro(person.id, notes) && !hidden ? (
                        <View
                          style={styles.introWrap}
                          onStartShouldSetResponder={() => true}
                        >
                          <IntroByPicker
                            person={person}
                            disabled={!!pendingIntroAsk(person.id, intros)}
                            onDisabledPress={() =>
                              showToast(
                                pendingIntroAskMessage(
                                  pendingIntroAsk(person.id, intros),
                                  person.firstName || person.name
                                )
                              )
                            }
                            onRequest={(bridge) => askForIntro(person, bridge)}
                          />
                        </View>
                      ) : null}
                    </View>
                  )}
                </View>
              </Pressable>
            );
          })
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
  title: {
    ...Typography.title,
    marginBottom: 4,
  },
  subtitle: {
    ...Typography.bodySm,
    color: Colors.textMuted,
    marginBottom: 16,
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
  },
  searchInput: {
    flex: 1,
    color: Colors.text,
    fontFamily: Fonts.sans,
    fontSize: 16,
    lineHeight: 22,
    paddingVertical: 10,
  },
  count: {
    ...Typography.caption,
    marginTop: 14,
    marginBottom: 4,
    minHeight: 16,
  },
  empty: {
    ...Typography.bodySm,
    marginTop: 40,
    textAlign: 'center',
    color: Colors.textMuted,
  },
  row: {
    flexDirection: 'row',
    gap: 14,
    paddingVertical: 18,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Colors.border,
  },
  rowLast: {
    borderBottomWidth: 0,
  },
  rowBody: { flex: 1, minWidth: 0 },
  name: {
    color: Colors.text,
    fontFamily: Fonts.sansSemi,
    fontSize: 16,
    lineHeight: 22,
    letterSpacing: -0.2,
  },
  nameGhost: {
    color: Colors.textSecondary,
    fontStyle: 'italic',
  },
  meta: {
    ...Typography.meta,
    color: Colors.textSecondary,
    marginTop: 2,
  },
  path: {
    ...Typography.caption,
    color: Colors.textMuted,
    marginTop: 4,
  },
  actions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 12,
  },
  actionsCol: {
    gap: 8,
    marginTop: 12,
  },
  primary: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: Radii.full,
    backgroundColor: Colors.accentSoft,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(214,180,119,0.4)',
  },
  primaryTxt: {
    color: Colors.accent,
    fontFamily: Fonts.sansSemi,
    fontSize: 13,
  },
  secondary: {
    paddingHorizontal: 4,
    paddingVertical: 8,
  },
  secondaryTxt: {
    color: Colors.textMuted,
    fontFamily: Fonts.sansMedium,
    fontSize: 13,
  },
  introWrap: {
    marginTop: 10,
  },
});
