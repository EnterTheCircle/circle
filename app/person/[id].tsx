import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { Avatar, PrimaryButton } from '@/components/ui';
import { HoldToConfirm } from '@/components/motionPrimitives';
import { ListCta } from '@/components/PersonListCard';
import { IntroByPicker } from '@/components/IntroByPicker';
import { IntroNoteSheet } from '@/components/IntroNoteSheet';
import {
  Person,
  getPerson,
  initialsFromName,
  isIdentityHidden,
  locationStateAbbr,
  personSkills,
  personSocialInterests,
  privacyPublicLine,
  type IntroRequest,
} from '@/constants/mockData';
import { Colors, Radii, Spacing } from '@/constants/theme';
import { useApp } from '@/context/AppContext';
import { personWorkLine, profileRelationshipLabel, realProfession } from '@/lib/profileDisplay';
import {
  allowsIntroRequests,
  allowsMakingIntros,
  askIntroToMessageTip,
  canMessagePerson,
  canRequestIntroTo,
  hasEligibleIntroBridge,
  pendingIntroAsk,
  pendingIntroAskMessage,
  shouldShowAskIntro,
} from '@/lib/introGate';

type Panel = 'none' | 'ask_note' | 'introduce';

function personFromIntro(id: string, intros: IntroRequest[]): Person | undefined {
  for (const i of intros) {
    if (i.fromId === id) {
      const name = i.fromName || 'Member';
      return {
        id,
        name,
        firstName: name.trim().split(/\s+/)[0] || name,
        profession: 'Member',
        location: '',
        interests: [],
        bio: '',
        degree: 2,
        color: Colors.accent,
        initials: initialsFromName(name),
        photo: '',
      };
    }
    if (i.toId === id) {
      const name = i.toName || 'Member';
      return {
        id,
        name,
        firstName: name.trim().split(/\s+/)[0] || name,
        profession: 'Member',
        location: '',
        interests: [],
        bio: '',
        degree: 2,
        color: Colors.accent,
        initials: initialsFromName(name),
        photo: '',
      };
    }
  }
  return undefined;
}

export default function PersonDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const {
    requestIntro,
    askHerToIntroduce,
    introduceHerTo,
    removeFromCircle,
    removeFromKnown,
    fetchPersonCircle,
    refreshNetwork,
    refreshNotes,
    networkFirst,
    networkSecond,
    knownPeople,
    intros,
    notes,
    profile,
    isKnown,
    showToast,
  } = useApp();

  useFocusEffect(
    useCallback(() => {
      void refreshNetwork();
      void refreshNotes();
    }, [refreshNetwork, refreshNotes])
  );

  const sid = String(id || '');
  const person = useMemo(() => {
    if (!sid) return undefined;
    const second = networkSecond.find((p) => p.id === sid);
    const base =
      getPerson(sid) ||
      networkFirst.find((p) => p.id === sid) ||
      second ||
      knownPeople.find((p) => p.id === sid) ||
      personFromIntro(sid, intros);
    if (!base) return undefined;
    // Keep every Circle bridge so Get introduced can offer a via choice.
    if (second && base.degree !== 1) {
      return {
        ...base,
        degree: 2 as const,
        via: second.via || base.via,
        viaId: second.viaId || base.viaId,
        bridges: second.bridges?.length ? second.bridges : base.bridges,
      };
    }
    return base;
  }, [sid, networkFirst, networkSecond, knownPeople, intros]);
  const [panel, setPanel] = useState<Panel>('none');
  const [herCircle, setHerCircle] = useState<Person[]>([]);
  const [loadingCircle, setLoadingCircle] = useState(false);
  const [busy, setBusy] = useState(false);
  const [activeBridge, setActiveBridge] = useState<{ id?: string; name?: string } | null>(null);
  const [askTarget, setAskTarget] = useState<Person | null>(null);

  const myCircle = useMemo(
    () => networkFirst.filter((p) => p.id !== person?.id),
    [networkFirst, person?.id]
  );

  const skills = useMemo(() => (person ? personSkills(person) : []), [person]);
  const social = useMemo(() => (person ? personSocialInterests(person) : []), [person]);
  const herProfessionals = useMemo(() => {
    const me = (profile.name || '').trim().toLowerCase();
    return [...herCircle]
      .filter((p) => {
        if (p.id === person?.id) return false;
        if (me && p.name.trim().toLowerCase() === me) return false;
        return true;
      })
      .sort((a, b) =>
        (realProfession(a.profession) || a.firstName).localeCompare(
          realProfession(b.profession) || b.firstName,
          undefined,
          { sensitivity: 'base' }
        )
      );
  }, [herCircle, person?.id, profile.name]);

  useEffect(() => {
    if (!person?.id || person.degree !== 1) return;
    const personId = person.id;
    let cancelled = false;
    (async () => {
      setLoadingCircle(true);
      const people = await fetchPersonCircle(personId);
      if (!cancelled) {
        setHerCircle(people);
        setLoadingCircle(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [person?.id, person?.degree, fetchPersonCircle]);

  if (!person) {
    return (
      <View style={styles.missing}>
        <Text style={{ color: Colors.text }}>Person not found</Text>
        <PrimaryButton title="Go back" onPress={() => router.back()} style={{ marginTop: 16 }} />
      </View>
    );
  }

  const introApproved = intros.some(
    (i) =>
      (i.toId === person.id || i.fromId === person.id) &&
      (i.status === 'accepted' || i.status === 'channel_open')
  );
  // Accepted intro reveals identity even if privacy still says ghost.
  const hidden = isIdentityHidden(person) && !introApproved;
  const known = isKnown(person.id) || person.layer === 'known';
  const first = person.degree === 1;
  const second = person.degree === 2;
  const publicLine = privacyPublicLine(person);
  const firstName = hidden ? 'them' : person.firstName;
  const region =
    person.showLocation === false ? null : person.location?.trim() || locationStateAbbr(person.location);
  const role = hidden ? '' : personWorkLine(person);
  const canNote = canMessagePerson(person, intros, notes);
  const askPending = second && !!pendingIntroAsk(person.id, intros);
  const allowAskIntro =
    second &&
    shouldShowAskIntro(person.id, notes) &&
    canRequestIntroTo(person.id, notes, intros) &&
    allowsIntroRequests(person) &&
    hasEligibleIntroBridge(person);
  const showAskIntro =
    second &&
    shouldShowAskIntro(person.id, notes) &&
    allowsIntroRequests(person) &&
    (hasEligibleIntroBridge(person) || askPending);

  const openNote = () =>
    router.push({ pathname: '/pulse/[id]', params: { id: 'new', peerId: person.id } });

  const run = async (fn: () => Promise<void>, opts?: { skipNav?: boolean }) => {
    if (busy) return;
    setBusy(true);
    try {
      await fn();
      setPanel('none');
      if (!opts?.skipNav) router.push('/introductions');
    } finally {
      setBusy(false);
    }
  };

  return (
    <KeyboardAvoidingView
      style={styles.screen}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      keyboardVerticalOffset={Platform.OS === 'ios' ? 64 : 0}
    >
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
        automaticallyAdjustKeyboardInsets={Platform.OS === 'ios'}
      >
        <View style={styles.hero}>
          <Avatar
            initials={hidden ? '?' : person.initials}
            color={hidden ? '#64748B' : person.color}
            size={96}
            glow
            photo={hidden ? undefined : person.photo}
          />
          <Text style={styles.name}>{hidden ? 'Confidential' : person.name}</Text>
          {hidden ? (
            publicLine && publicLine !== 'Private' ? (
              <Text style={styles.professionHero}>{publicLine}</Text>
            ) : null
          ) : role ? (
            <Text style={styles.professionHero}>{role}</Text>
          ) : null}
          {!hidden && region ? <Text style={styles.location}>{region}</Text> : null}
          <Text style={styles.path}>
            {profileRelationshipLabel({ ...person, layer: known ? 'known' : person.layer })}
            {person.via && !first ? ` · via ${person.via}` : ''}
          </Text>
        </View>

        {known ? (
          <>
            <PrimaryButton
              title="Add to Circle"
              onPress={() =>
                router.push({
                  pathname: '/connect',
                  params: { personId: person.id, intent: 'circle' },
                })
              }
              style={{ marginBottom: 8 }}
            />
            <Text style={[styles.path, { marginBottom: 22, textAlign: 'center' }]}>
              If they save you as Known too, Circle lands automatically.
            </Text>
          </>
        ) : null}

        {!hidden && skills.length > 0 ? (
          <View style={styles.block}>
            <Text style={styles.label}>Skills</Text>
            <View style={styles.tags}>
              {skills.map((i) => (
                <View key={i} style={styles.skillTag}>
                  <Text style={styles.skillText}>{i}</Text>
                </View>
              ))}
            </View>
          </View>
        ) : null}

        {!hidden && social.length > 0 ? (
          <View style={styles.block}>
            <Text style={styles.label}>Interests</Text>
            <View style={styles.tags}>
              {social.map((i) => (
                <View key={i} style={styles.socialTag}>
                  <Text style={styles.socialText}>{i}</Text>
                </View>
              ))}
            </View>
          </View>
        ) : null}

        {first && !known ? (
          <View style={styles.block}>
            <Text style={styles.label}>Circle</Text>
            {loadingCircle ? (
              <ActivityIndicator color={Colors.accent} style={{ marginTop: 16 }} />
            ) : (
              <>
              <Pressable
                style={[styles.pick, styles.youPick]}
                onPress={() => router.push('/(tabs)/profile')}
              >
                <View style={styles.youAvatar}>
                  <Avatar
                    initials={initialsFromName(profile.name)}
                    photo={profile.photo}
                    color={Colors.accent}
                    size={40}
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.pickName}>You</Text>
                  <Text style={styles.pickMeta}>In their Circle</Text>
                </View>
              </Pressable>
              {herProfessionals.length === 0 ? (
                <Text style={styles.empty}>No one else yet.</Text>
              ) : (
              herProfessionals.map((t) => {
                const revealed = intros.some(
                  (i) =>
                    (i.toId === t.id || i.fromId === t.id) &&
                    (i.status === 'accepted' || i.status === 'channel_open')
                );
                const hide = isIdentityHidden(t) && !revealed;
                const publicLine = privacyPublicLine(t);
                const theirRole =
                  hide ? '' : personWorkLine(t);
                const place =
                  t.showLocation === false ? null : locationStateAbbr(t.location) || t.location;
                const canAskThem =
                  allowsMakingIntros(person) &&
                  allowsIntroRequests(t) &&
                  !canMessagePerson(t, intros, notes);
                return (
                  <Pressable
                    key={t.id}
                    style={styles.pick}
                    disabled={busy}
                    onPress={() => {
                      if (canAskThem) setAskTarget(t);
                      else router.push(`/person/${t.id}`);
                    }}
                  >
                    <Avatar
                      initials={hide ? '?' : t.initials}
                      photo={hide ? undefined : t.photo}
                      color={hide ? '#64748B' : t.color}
                      size={40}
                    />
                    <View style={{ flex: 1 }}>
                      <Text style={styles.pickName}>
                        {hide ? 'Confidential' : t.name}
                      </Text>
                      <Text style={styles.pickMeta}>
                        {hide
                          ? publicLine !== 'Private'
                            ? publicLine
                            : place || 'In reach'
                          : [theirRole, place].filter(Boolean).join(' · ')}
                      </Text>
                    </View>
                    {canAskThem ? (
                      <ListCta
                        title="Ask for intro"
                        onPress={() => setAskTarget(t)}
                      />
                    ) : null}
                  </Pressable>
                );
              })
              )}
              </>
            )}
          </View>
        ) : null}

        <View style={styles.actions}>
          {canNote ? (
            <PrimaryButton title="Message" variant="secondary" onPress={openNote} />
          ) : showAskIntro && second && !hidden ? (
            <PrimaryButton
              title="Message"
              variant="secondary"
              muted
              onPress={() =>
                showToast(askIntroToMessageTip(person.firstName || person.name), {
                  tone: 'warm',
                })
              }
            />
          ) : null}

          {first && !hidden && !known && myCircle.length > 0 && allowsIntroRequests(person) ? (
            <PrimaryButton
              title="Introduce"
              variant="secondary"
              onPress={() => setPanel(panel === 'introduce' ? 'none' : 'introduce')}
            />
          ) : null}

          {showAskIntro ? (
            <IntroByPicker
              person={person}
              variant="primary"
              disabled={askPending || !allowAskIntro}
              onDisabledPress={() =>
                showToast(
                  pendingIntroAskMessage(
                    pendingIntroAsk(person.id, intros),
                    person.firstName || person.name
                  )
                )
              }
              onRequest={(bridge) => {
                setActiveBridge(bridge || null);
                setPanel('ask_note');
              }}
            />
          ) : null}

          {first && !known ? (
            <HoldToConfirm
              label={`Hold to remove ${firstName}`}
              holdingLabel="Keep holding…"
              doneLabel="Removing…"
              disabled={busy}
              onConfirm={() => {
                void (async () => {
                  setBusy(true);
                  const ok = await removeFromCircle(person.id);
                  setBusy(false);
                  if (ok) router.replace('/(tabs)');
                })();
              }}
              style={{ marginTop: 4 }}
            />
          ) : null}
          {known ? (
            <HoldToConfirm
              label={`Hold to remove ${firstName}`}
              holdingLabel="Keep holding…"
              doneLabel="Removing…"
              disabled={busy}
              onConfirm={() => {
                void (async () => {
                  setBusy(true);
                  const ok = await removeFromKnown(person.id);
                  setBusy(false);
                  if (ok) router.replace('/(tabs)/discover');
                })();
              }}
              style={{ marginTop: 4 }}
            />
          ) : null}
        </View>

        <IntroNoteSheet
          visible={panel === 'ask_note'}
          title={`Get introduced to ${firstName}`}
          body={`Optional short note for ${
            (activeBridge?.id && getPerson(activeBridge.id)?.firstName) ||
            activeBridge?.name?.split(/\s+/)[0] ||
            person.via?.split(' ')[0] ||
            'your bridge'
          }, or send without one.`}
          placeholder="Optional note"
          confirmLabel="Send with note"
          skipLabel="Send without a note"
          requireNote
          onClose={() => {
            setPanel('none');
            setActiveBridge(null);
          }}
          onConfirm={(note) => {
            const ok = requestIntro(person.id, note, activeBridge || undefined);
            if (ok) {
              setPanel('none');
              setActiveBridge(null);
              router.push('/introductions');
            }
          }}
          onSkip={() => {
            const ok = requestIntro(person.id, '', activeBridge || undefined);
            if (ok) {
              setPanel('none');
              setActiveBridge(null);
              router.push('/introductions');
            }
          }}
        />

        <IntroNoteSheet
          visible={!!askTarget}
          title={`Get introduced to ${askTarget?.firstName || askTarget?.name || 'them'}`}
          body={`Optional short note for ${person?.firstName || 'your bridge'}, or send without one.`}
          placeholder="Optional note"
          confirmLabel="Send with note"
          skipLabel="Send without a note"
          requireNote
          onClose={() => setAskTarget(null)}
          onConfirm={(note) => {
            if (!person || !askTarget) return;
            void run(() => askHerToIntroduce(person, askTarget, note));
            setAskTarget(null);
          }}
          onSkip={() => {
            if (!person || !askTarget) return;
            void run(() => askHerToIntroduce(person, askTarget, ''));
            setAskTarget(null);
          }}
        />

        {panel === 'introduce' ? (
          <View style={styles.panel}>
            <Text style={styles.panelTitle}>Introduce {firstName} to</Text>
            {myCircle.filter((t) => allowsIntroRequests(t)).map((t) => (
              <Pressable
                key={t.id}
                style={styles.pick}
                disabled={busy}
                onPress={() => run(() => introduceHerTo(person, t))}
              >
                <Avatar initials={t.initials} photo={t.photo} color={t.color} size={40} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.pickName}>{t.name}</Text>
                  <Text style={styles.pickMeta}>
                    {[personWorkLine(t), locationStateAbbr(t.location)].filter(Boolean).join(' · ')}
                  </Text>
                </View>
              </Pressable>
            ))}
          </View>
        ) : null}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.bg },
  content: {
    paddingHorizontal: Spacing.xl,
    paddingTop: 28,
    paddingBottom: 56,
    maxWidth: 560,
    width: '100%',
    alignSelf: 'center',
  },
  missing: { flex: 1, backgroundColor: Colors.bg, alignItems: 'center', justifyContent: 'center' },
  hero: { alignItems: 'center', marginBottom: 28, gap: 4 },
  professionHero: {
    color: Colors.accent,
    fontSize: 16,
    fontWeight: '600',
    letterSpacing: 0.2,
    marginTop: 4,
    textAlign: 'center',
  },
  name: {
    color: Colors.text,
    fontSize: 26,
    fontWeight: '700',
    letterSpacing: -0.5,
    marginTop: 14,
    textAlign: 'center',
  },
  location: { color: Colors.textMuted, fontSize: 13, marginTop: 2 },
  path: { color: Colors.cyan, fontSize: 12, fontWeight: '600', marginTop: 10 },
  block: { marginBottom: 22 },
  label: {
    color: Colors.textMuted,
    fontSize: 11,
    letterSpacing: 1.6,
    fontWeight: '700',
    textTransform: 'uppercase',
    marginBottom: 8,
  },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  skillTag: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: Radii.full,
    backgroundColor: Colors.accentSoft,
    borderWidth: 1,
    borderColor: 'rgba(214,180,119,0.35)',
  },
  skillText: { color: Colors.accent, fontSize: 12, fontWeight: '600' },
  socialTag: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: Radii.full,
    backgroundColor: Colors.bgElevated,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  socialText: { color: Colors.textMuted, fontSize: 11, fontWeight: '500' },
  actions: { gap: 10, marginTop: 4 },
  panel: {
    marginTop: 22,
    padding: 16,
    borderRadius: Radii.xl,
    borderWidth: 1,
    borderColor: Colors.borderStrong,
    backgroundColor: Colors.bgElevated,
    gap: 10,
  },
  panelTitle: { color: Colors.text, fontSize: 16, fontWeight: '700' },
  whyHint: { color: Colors.textMuted, fontSize: 12, lineHeight: 16 },
  removeBody: { color: Colors.textSecondary, fontSize: 14, lineHeight: 20 },
  empty: { color: Colors.textMuted, marginTop: 8 },
  pick: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Colors.border,
  },
  youPick: {
    borderBottomColor: 'rgba(214,180,119,0.28)',
  },
  youAvatar: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: 'rgba(214,180,119,0.72)',
  },
  pickName: { color: Colors.text, fontWeight: '700', fontSize: 15 },
  pickMeta: { color: Colors.textMuted, fontSize: 12, marginTop: 2 },
  askLink: { color: Colors.cyan, fontSize: 12, fontWeight: '700' },
  singleInput: {
    borderWidth: 1,
    borderColor: Colors.borderStrong,
    borderRadius: Radii.lg,
    paddingHorizontal: 12,
    paddingVertical: 10,
    color: Colors.text,
    backgroundColor: Colors.bg,
    fontSize: 14,
  },
});
