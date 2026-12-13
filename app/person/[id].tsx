import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Avatar, PrimaryButton } from '@/components/ui';
import { IntroByPicker } from '@/components/IntroByPicker';
import {
  Person,
  degreeLabel,
  getPerson,
  isIdentityHidden,
  locationStateAbbr,
  personSkills,
  personSocialInterests,
  privacyPublicLine,
} from '@/constants/mockData';
import { Colors, Radii, Spacing } from '@/constants/theme';
import { useApp } from '@/context/AppContext';
import { realProfession } from '@/lib/profileDisplay';

type Panel = 'none' | 'ask_second' | 'introduce' | 'remove';

export default function PersonDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const {
    requestIntro,
    askHerToIntroduce,
    introduceHerTo,
    removeFromCircle,
    fetchPersonCircle,
    networkFirst,
    intros,
    profile,
    isKnown,
  } = useApp();

  const person = getPerson(String(id));
  const [panel, setPanel] = useState<Panel>('none');
  const [herCircle, setHerCircle] = useState<Person[]>([]);
  const [loadingCircle, setLoadingCircle] = useState(false);
  const [introNote, setIntroNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [activeBridge, setActiveBridge] = useState<{ id?: string; name?: string } | null>(null);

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

  const hidden = isIdentityHidden(person);
  const known = isKnown(person.id) || person.layer === 'known';
  const first = person.degree === 1;
  const second = person.degree === 2;
  const introApproved = intros.some(
    (i) => i.toId === person.id && (i.status === 'accepted' || i.status === 'channel_open')
  );
  const displayName = hidden ? privacyPublicLine(person) : person.name;
  const firstName = hidden ? 'them' : person.firstName;
  const region = person.showLocation === false ? null : locationStateAbbr(person.location);
  const role =
    hidden || person.showProfession === false ? '' : realProfession(person.profession);
  const canNote = (first && !hidden && !known) || (second && introApproved);

  const openNote = () =>
    router.push({ pathname: '/note/[id]', params: { id: 'new', peerId: person.id } });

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
          <Text style={styles.name}>{hidden ? 'Confidential' : displayName}</Text>
          {role ? <Text style={styles.professionHero}>{role}</Text> : null}
          {region ? <Text style={styles.location}>{region}</Text> : null}
          <Text style={styles.path}>
            {known ? 'Known' : degreeLabel(person.degree)}
            {person.via ? ` · via ${person.via}` : ''}
          </Text>
        </View>

        {known ? (
          <PrimaryButton
            title="Add to Circle"
            onPress={() =>
              router.push({
                pathname: '/connect',
                params: { personId: person.id, intent: 'circle' },
              })
            }
            style={{ marginBottom: 22 }}
          />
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
            ) : herProfessionals.length === 0 ? (
              <Text style={styles.empty}>No one else yet.</Text>
            ) : (
              herProfessionals.map((t) => {
                const hide = isIdentityHidden(t);
                const theirRole = hide
                  ? privacyPublicLine(t)
                  : t.showProfession === false
                    ? ''
                    : realProfession(t.profession);
                const line = hide
                  ? locationStateAbbr(t.location) || 'Confidential'
                  : `${t.firstName}${locationStateAbbr(t.location) ? ` | ${locationStateAbbr(t.location)}` : ''}`;
                return (
                  <Pressable
                    key={t.id}
                    style={styles.pick}
                    disabled={busy}
                    onPress={() => void run(() => askHerToIntroduce(person, t))}
                  >
                    <Avatar
                      initials={hide ? '?' : t.initials}
                      photo={hide ? undefined : t.photo}
                      color={hide ? '#64748B' : t.color}
                      size={40}
                    />
                    <View style={{ flex: 1 }}>
                      <Text style={styles.pickName}>{hide ? theirRole || 'Confidential' : t.name}</Text>
                      <Text style={styles.pickMeta}>
                        {[theirRole && !hide ? theirRole : null, line].filter(Boolean).join(' · ')}
                      </Text>
                    </View>
                    <Text style={styles.askLink}>Ask</Text>
                  </Pressable>
                );
              })
            )}
          </View>
        ) : null}

        <View style={styles.actions}>
          {canNote ? <PrimaryButton title="Message" onPress={openNote} /> : null}

          {first && !hidden && !known && myCircle.length > 0 ? (
            <PrimaryButton
              title="Introduce"
              variant="secondary"
              onPress={() => setPanel(panel === 'introduce' ? 'none' : 'introduce')}
            />
          ) : null}

          {second && !introApproved ? (
            <IntroByPicker
              person={person}
              onRequest={(bridge) => {
                setActiveBridge(bridge || null);
                setPanel('ask_second');
              }}
            />
          ) : null}

          {first && !known ? (
            <PrimaryButton
              title="Remove from Circle"
              variant="ghost"
              onPress={() => setPanel(panel === 'remove' ? 'none' : 'remove')}
            />
          ) : null}
        </View>

        {panel === 'ask_second' ? (
          <View style={styles.panel}>
            <Text style={styles.panelTitle}>
              Get introduced to {firstName} by{' '}
              {(activeBridge?.id && getPerson(activeBridge.id)?.firstName) ||
                activeBridge?.name?.split(/\s+/)[0] ||
                person.via?.split(' ')[0] ||
                'mutual'}
            </Text>
            <TextInput
              value={introNote}
              onChangeText={(t) => setIntroNote(t.slice(0, 50))}
              placeholder="Why"
              placeholderTextColor={Colors.textMuted}
              style={styles.singleInput}
              maxLength={50}
              returnKeyType="send"
              onSubmitEditing={() => {
                const ok = requestIntro(person.id, introNote, activeBridge || undefined);
                if (ok) {
                  setIntroNote('');
                  setPanel('none');
                  setActiveBridge(null);
                  router.push('/introductions');
                }
              }}
            />
            <PrimaryButton
              title="Send"
              onPress={() => {
                const ok = requestIntro(person.id, introNote, activeBridge || undefined);
                if (ok) {
                  setIntroNote('');
                  setPanel('none');
                  setActiveBridge(null);
                  router.push('/introductions');
                }
              }}
            />
          </View>
        ) : null}

        {panel === 'remove' ? (
          <View style={styles.panel}>
            <Text style={styles.panelTitle}>Remove {firstName} from your Circle?</Text>
            <Text style={styles.removeBody}>
              They leave your orbit. Continue?
            </Text>
            <PrimaryButton
              title={busy ? 'Removing…' : 'Continue'}
              variant="danger"
              disabled={busy}
              onPress={() => {
                void (async () => {
                  setBusy(true);
                  const ok = await removeFromCircle(person.id);
                  setBusy(false);
                  if (ok) {
                    setPanel('none');
                    router.replace('/(tabs)');
                  }
                })();
              }}
            />
            <PrimaryButton title="Cancel" variant="ghost" onPress={() => setPanel('none')} />
          </View>
        ) : null}

        {panel === 'introduce' ? (
          <View style={styles.panel}>
            <Text style={styles.panelTitle}>Introduce {firstName} to</Text>
            {myCircle.map((t) => (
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
                    {[realProfession(t.profession), locationStateAbbr(t.location)].filter(Boolean).join(' · ')}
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
    borderColor: 'rgba(196,165,116,0.35)',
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
