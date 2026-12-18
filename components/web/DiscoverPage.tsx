import React, { useMemo, useState } from 'react';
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
import { useRouter } from 'expo-router';
import { Glyph } from '@/components/Glyph';
import { OrbitAvatar } from '@/components/OrbitAvatar';
import { PrimaryButton } from '@/components/ui';
import { IntroByPicker } from '@/components/IntroByPicker';
import { IntroNoteSheet } from '@/components/IntroNoteSheet';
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
import { Colors, Radii } from '@/constants/theme';
import { rankDiscoverResults } from '@/lib/discoverRank';
import { personWorkLine } from '@/lib/profileDisplay';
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
import { orbitLayerTone } from '@/lib/orbitVisual';
import { useApp } from '@/context/AppContext';
import { useIsNarrowWeb } from '@/lib/useWebLayout';

export default function DiscoverWeb() {
  const router = useRouter();
  const narrow = useIsNarrowWeb();
  const { requestIntro, showToast, networkFirst, networkSecond, intros, notes } = useApp();
  const [query, setQuery] = useState('');
  const [submitted, setSubmitted] = useState('');
  const [selected, setSelected] = useState<Person | null>(null);
  const [introAsk, setIntroAsk] = useState<{
    person: Person;
    bridge?: { id?: string; name?: string };
  } | null>(null);

  const reach = useMemo(
    () => {
      void networkFirst;
      void networkSecond;
      return discoverPool()
        .map(enrichPerson)
        .filter((p) => p.discoverable !== 'hidden');
    },
    [networkFirst, networkSecond]
  );

  const results = useMemo(() => {
    const q = submitted.trim() || query.trim();
    if (!q) return reach;
    return rankDiscoverResults(reach, q);
  }, [submitted, query, reach]);

  const askForIntro = (person: Person, bridge?: { id?: string; name?: string }) => {
    if (person.layer === 'known') {
      router.push({ pathname: '/connect', params: { personId: person.id, intent: 'circle' } });
      return;
    }
    if (person.degree === 1) {
      router.push({ pathname: '/(tabs)', params: { focus: person.id } });
      return;
    }
    if (pendingIntroAsk(person.id, intros)) {
      showToast(
        pendingIntroAskMessage(pendingIntroAsk(person.id, intros), person.firstName || person.name)
      );
      return;
    }
    if (!allowsIntroRequests(person)) {
      showToast(`${person.firstName || person.name} is not taking intro requests`);
      return;
    }
    const chosen = bridge?.id ? getPerson(bridge.id) : undefined;
    if (chosen && !allowsMakingIntros(chosen)) {
      showToast(`${chosen.firstName || chosen.name} is not making introductions`);
      return;
    }
    if (!eligibleIntroBridges(person, bridge?.id).length) {
      showToast('No one in your Circle can make this intro right now');
      return;
    }
    if (!canRequestIntroTo(person.id, notes, intros)) return;
    setIntroAsk({ person, bridge });
  };

  const sendIntroAsk = (note: string) => {
    if (!introAsk) return;
    requestIntro(introAsk.person.id, note, introAsk.bridge);
    setIntroAsk(null);
    router.push('/(tabs)/introductions');
  };

  const canMessage = (person: Person) => canMessagePerson(person, intros, notes);

  const openNote = (person: Person) => {
    router.push({
      pathname: '/pulse/[id]',
      params: { id: 'new', peerId: person.id },
    });
  };

  const detail = selected && results.find((p) => p.id === selected.id) ? selected : results[0];

  return (
    <KeyboardAvoidingView
      style={[styles.page, narrow && styles.pageNarrow]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <View style={[styles.top, narrow && styles.topNarrow]}>
        <View style={{ flex: 1 }}>
          <Text style={[styles.title, narrow && styles.titleNarrow]}>Discover</Text>
          <Text style={styles.sub}>
            {reach.length === 0 ? 'Connect people to search here.' : `${reach.length} in reach`}
          </Text>
        </View>
      </View>

      <View style={styles.search}>
        <Glyph name="search" size={18} color={Colors.textMuted} />
        <TextInput
          value={query}
          onChangeText={(t) => {
            setQuery(t);
            setSubmitted(t);
          }}
          placeholder="Search"
          placeholderTextColor={Colors.textMuted}
          style={styles.searchInput}
          maxLength={40}
          autoCorrect={false}
          onSubmitEditing={() => setSubmitted(query)}
        />
        {query ? (
          <Pressable
            onPress={() => {
              setQuery('');
              setSubmitted('');
            }}
          >
            <Glyph name="close" size={16} color={Colors.textMuted} />
          </Pressable>
        ) : null}
      </View>

      <View style={[styles.body, narrow && styles.bodyNarrow]}>
        <ScrollView style={styles.gridWrap} contentContainerStyle={[styles.grid, narrow && styles.gridNarrow]}>
          {results.map((person) => {
            const active = detail?.id === person.id;
            const ghost = isGhostToSecond(person);
            const profession =
              person.showProfession === false
                ? 'Profession hidden'
                : personWorkLine(person) || 'Profession not listed';
            return (
              <Pressable
                key={person.id}
                onPress={() => setSelected(person)}
                style={[
                  styles.card,
                  narrow && styles.cardNarrow,
                  person.degree === 1 ? styles.cardDirect : styles.cardThrough,
                  active && styles.cardActive,
                ]}
              >
                <View style={styles.avatarWrap}>
                  <OrbitAvatar
                    photo={person.photo}
                    size={56}
                    tone={orbitLayerTone(person)}
                    hidden={ghost || !!person.confidential}
                  />
                </View>
                <Text style={[styles.name, (ghost || person.confidential) && styles.nameGhost]} numberOfLines={2}>
                  {ghost ? 'Confidential' : person.confidential ? person.profession : person.name}
                </Text>
                <Text style={styles.meta} numberOfLines={2}>
                  {ghost || person.confidential ? privacyPublicLine(person) : profession}
                </Text>
                <Text style={styles.path}>
                  {person.degree === 1
                    ? orbitLayerTone(person) === 'known'
                      ? 'Known'
                      : 'Circle'
                    : 'In reach'}
                </Text>
              </Pressable>
            );
          })}
          {results.length === 0 ? (
            <Text style={styles.empty}>No matches yet.</Text>
          ) : null}
        </ScrollView>

        {detail ? (
          <PersonPane
            person={detail}
            narrow={narrow}
            canMessage={canMessage(detail)}
            canAskIntro={
              shouldShowAskIntro(detail.id, notes) &&
              canRequestIntroTo(detail.id, notes, intros) &&
              allowsIntroRequests(detail) &&
              eligibleIntroBridges(detail).length > 0
            }
            askPending={
              shouldShowAskIntro(detail.id, notes) && !!pendingIntroAsk(detail.id, intros)
            }
            onAsk={askForIntro}
            onAskPending={() =>
              showToast(
                pendingIntroAskMessage(
                  pendingIntroAsk(detail.id, intros),
                  detail.firstName || detail.name
                ),
                { tone: 'warm' }
              )
            }
            onMessage={openNote}
            onMessageBlocked={() =>
              showToast(askIntroToMessageTip(detail.firstName || detail.name), {
                tone: 'warm',
              })
            }
            onProfile={() => router.push(`/person/${detail.id}`)}
          />
        ) : null}
      </View>
      <IntroNoteSheet
        visible={!!introAsk}
        title={`Get introduced to ${
          introAsk?.person.firstName || introAsk?.person.name?.split(/\s+/)[0] || 'them'
        }`}
        body="Add a short note, or send without one."
        placeholder="Optional note"
        confirmLabel="Send with note"
        skipLabel="Send without a note"
        onClose={() => setIntroAsk(null)}
        onConfirm={(note) => sendIntroAsk(note)}
        onSkip={() => sendIntroAsk('')}
      />
    </KeyboardAvoidingView>
  );
}

function PersonPane({
  person,
  narrow,
  canMessage,
  canAskIntro = true,
  askPending = false,
  onAsk,
  onAskPending,
  onMessage,
  onMessageBlocked,
  onProfile,
}: {
  person: Person;
  narrow?: boolean;
  canMessage: boolean;
  canAskIntro?: boolean;
  askPending?: boolean;
  onAsk: (p: Person, bridge?: { id?: string; name?: string }) => void;
  onAskPending?: () => void;
  onMessage: (p: Person) => void;
  onMessageBlocked?: () => void;
  onProfile: () => void;
}) {
  const bridges = personBridges(person);
  const isDirect = person.degree === 1 && person.layer !== 'known';
  const ghost = isGhostToSecond(person);
  const profession =
    person.showProfession === false
      ? 'Profession hidden'
      : personWorkLine(person) || 'Profession not listed';
  const location = person.showLocation === false ? 'Location hidden' : person.location;
  const pathLabel = ghost
    ? 'Hidden'
    : isDirect
      ? 'Direct'
      : bridges.length
        ? `Via ${bridges
            .map((b) => getPerson(b.id)?.firstName || b.name.split(/\s+/)[0])
            .filter(Boolean)
            .join(', ')}`
        : 'In reach';

  return (
    <View style={[styles.pane, narrow && styles.paneNarrow]}>
      <View style={styles.paneHead}>
        <OrbitAvatar
          photo={person.photo}
          size={72}
          tone={orbitLayerTone(person)}
          hidden={ghost || isConfidential(person)}
        />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={[styles.paneName, (ghost || isConfidential(person)) && styles.nameGhost]} numberOfLines={2}>
            {ghost ? 'Confidential' : isConfidential(person) ? person.profession : person.name}
          </Text>
          <Text style={styles.paneMeta} numberOfLines={2}>
            {ghost || isConfidential(person)
              ? privacyPublicLine(person)
              : `${profession}${location ? ` · ${location}` : ''}`}
          </Text>
        </View>
      </View>

      <View style={styles.pathChip}>
        <Text style={styles.pathChipTxt}>{pathLabel}</Text>
      </View>


      <View style={styles.paneActions}>
        {isDirect ? (
          <>
            {canMessage ? (
              <PrimaryButton title="Message" onPress={() => onMessage(person)} />
            ) : null}
            {allowsMakingIntros(person) ? (
              <PrimaryButton
                title="Ask to introduce"
                variant="secondary"
                onPress={() => onAsk(person)}
              />
            ) : null}
          </>
        ) : (
          <>
            {canMessage && !ghost ? (
              <PrimaryButton title="Message" onPress={() => onMessage(person)} />
            ) : !ghost && (canAskIntro || askPending) && onMessageBlocked ? (
              <PrimaryButton title="Message" muted onPress={onMessageBlocked} />
            ) : null}
            {(canAskIntro || askPending) ? (
              <IntroByPicker
                person={person}
                variant={canMessage ? 'ghost' : 'primary'}
                disabled={askPending}
                onDisabledPress={onAskPending}
                onRequest={(bridge) => onAsk(person, bridge)}
              />
            ) : null}
          </>
        )}
        <PrimaryButton title="Profile" variant="ghost" onPress={onProfile} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: Colors.bg, paddingHorizontal: 40, paddingTop: 32, paddingBottom: 24 },
  pageNarrow: { paddingHorizontal: 16, paddingTop: 16, paddingBottom: 96 },
  top: { flexDirection: 'row', alignItems: 'flex-start', marginBottom: 22 },
  topNarrow: { flexWrap: 'wrap', gap: 12 },
  kicker: { color: Colors.accent, fontSize: 12, fontWeight: '800', letterSpacing: 1, textTransform: 'uppercase' },
  title: { color: Colors.text, fontSize: 36, fontWeight: '800', marginTop: 6, letterSpacing: -0.8 },
  titleNarrow: { fontSize: 28 },
  sub: { color: Colors.textMuted, marginTop: 8, fontSize: 15, maxWidth: 520, lineHeight: 22 },
  saved: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radii.full,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  savedText: { color: Colors.accent, fontWeight: '700', fontSize: 13 },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: Colors.bgCard,
    borderWidth: 1,
    borderColor: Colors.borderStrong,
    borderRadius: Radii.lg,
    paddingHorizontal: 16,
    paddingVertical: 4,
    maxWidth: 720,
  },
  searchInput: { flex: 1, color: Colors.text, fontSize: 16, paddingVertical: 14 },
  body: { flex: 1, flexDirection: 'row', gap: 20, marginTop: 20, minHeight: 0, alignItems: 'flex-start' },
  bodyNarrow: { flexDirection: 'column', gap: 14 },
  gridWrap: { flex: 1 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 14, paddingBottom: 40 },
  gridNarrow: { paddingBottom: 16 },
  card: {
    width: 180,
    backgroundColor: Colors.bgCard,
    borderRadius: Radii.lg,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: 14,
  },
  cardNarrow: { width: '47%' as unknown as number, minWidth: 140, flexGrow: 1 },
  cardDirect: {
    backgroundColor: 'rgba(34,211,238,0.05)',
    borderColor: 'rgba(34,211,238,0.18)',
  },
  cardThrough: {
    backgroundColor: 'rgba(167,139,250,0.06)',
    borderColor: 'rgba(167,139,250,0.2)',
  },
  cardActive: { borderColor: Colors.accent, backgroundColor: Colors.accentSoft },
  avatarWrap: { marginBottom: 10 },
  name: { color: Colors.text, fontWeight: '700', fontSize: 14 },
  nameGhost: { color: Colors.textSecondary, fontStyle: 'italic' },
  meta: { color: Colors.textSecondary, fontSize: 12, marginTop: 4, minHeight: 32 },
  path: { color: Colors.accent, fontSize: 11, fontWeight: '600', marginTop: 6 },
  empty: { color: Colors.textMuted, marginTop: 24 },
  pane: {
    width: 340,
    backgroundColor: '#101018',
    borderRadius: 20,
    borderWidth: 1,
    borderColor: 'rgba(167,139,250,0.28)',
    padding: 18,
    alignSelf: 'flex-start',
  },
  paneNarrow: { width: '100%', alignSelf: 'stretch' },
  paneHead: { flexDirection: 'row', gap: 14, alignItems: 'center' },
  paneName: { color: Colors.text, fontSize: 18, fontWeight: '800', letterSpacing: -0.3 },
  paneMeta: { color: Colors.textSecondary, marginTop: 4, fontSize: 13, lineHeight: 18 },
  prefers: { color: Colors.textMuted, marginTop: 4, fontSize: 12 },
  pathChip: {
    alignSelf: 'flex-start',
    marginTop: 14,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: 'rgba(167,139,250,0.12)',
    borderWidth: 1,
    borderColor: 'rgba(167,139,250,0.28)',
  },
  pathChipTxt: { color: '#C4B5FD', fontSize: 12, fontWeight: '700' },
  paneActions: { gap: 8, marginTop: 16 },
  paneRow: { flexDirection: 'row', gap: 8 },
});
