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
import {
  ME,
  Person,
  channelLabel,
  degreeLabel,
  getPerson,
  isIdentityHidden,
  locationStateAbbr,
  openPreferredChannel,
  personBridges,
  personSkills,
  personSocialInterests,
  privacyPublicLine,
} from '@/constants/mockData';
import { Colors, Radii, Spacing } from '@/constants/theme';
import { useApp } from '@/context/AppContext';

type Panel = 'none' | 'ask' | 'ask_second' | 'help' | 'introduce';

export default function PersonDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const {
    rememberPerson,
    isSaved,
    requestIntro,
    askHerToIntroduce,
    offerHelp,
    introduceHerTo,
    fetchPersonCircle,
    networkFirst,
    intros,
    profile,
    showToast,
    isKnown,
    connectionRecords,
  } = useApp();

  const person = getPerson(String(id));
  const [panel, setPanel] = useState<Panel>('none');
  const [herCircle, setHerCircle] = useState<Person[]>([]);
  const [loadingCircle, setLoadingCircle] = useState(false);
  const [helpNote, setHelpNote] = useState('');
  const [introNote, setIntroNote] = useState('');
  const [busy, setBusy] = useState(false);

  const myCircle = useMemo(
    () => networkFirst.filter((p) => p.id !== person?.id),
    [networkFirst, person?.id]
  );

  const skills = useMemo(() => (person ? personSkills(person) : []), [person]);
  const social = useMemo(() => (person ? personSocialInterests(person) : []), [person]);
  const bridges = useMemo(() => (person ? personBridges(person) : []), [person]);
  const [activeBridge, setActiveBridge] = useState<{ id?: string; name?: string } | null>(null);

  /** Profession-first sort so founders can scan roles at a glance. */
  const herProfessionals = useMemo(() => {
    return [...herCircle].sort((a, b) =>
      (a.profession || '').localeCompare(b.profession || '', undefined, { sensitivity: 'base' })
    );
  }, [herCircle]);

  // Always load Direct orbit for 1st-degree — professional browse is first-class.
  useEffect(() => {
    if (!person || person.degree !== 1) return;
    let cancelled = false;
    (async () => {
      setLoadingCircle(true);
      const people = await fetchPersonCircle(person.id);
      if (!cancelled) {
        setHerCircle(people);
        setLoadingCircle(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [person, fetchPersonCircle]);

  if (!person) {
    return (
      <View style={styles.missing}>
        <Text style={{ color: Colors.text }}>Person not found</Text>
        <PrimaryButton title="Go back" onPress={() => router.back()} style={{ marginTop: 16 }} />
      </View>
    );
  }

  const saved = isSaved(person.id);
  const hidden = isIdentityHidden(person);
  const known = isKnown(person.id) || person.layer === 'known';
  const first = person.degree === 1;
  const second = person.degree === 2;
  const record = connectionRecords.find((r) => r.personId === person.id);
  const introApproved = intros.some(
    (i) => i.toId === person.id && (i.status === 'accepted' || i.status === 'channel_open')
  );
  const preferredChannel = person.contactChannel ? channelLabel(person.contactChannel) : null;
  const displayName = hidden ? privacyPublicLine(person) : person.name;
  const firstName = hidden ? 'them' : person.firstName;
  const region = locationStateAbbr(person.location);

  const messageTarget = async () => {
    const from = profile.name.split(' ')[0] || ME.firstName;
    const result = await openPreferredChannel(
      person,
      `Hi ${person.firstName}, it's ${from} from MyCircle.`,
      { subject: `Hello from ${from}` }
    );
    if (result === 'opened') {
      showToast(`Opening ${channelLabel(person.contactChannel || 'mycircle')}`);
    } else if (result === 'mycircle') {
      showToast(`${person.name} prefers in-app notices`);
    } else {
      showToast(`${channelLabel(person.contactChannel || 'mycircle')} not available`);
    }
  };

  const run = async (fn: () => Promise<void>, opts?: { skipNav?: boolean }) => {
    if (busy) return;
    setBusy(true);
    try {
      await fn();
      setPanel('none');
      setHelpNote('');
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
          size={88}
          glow
          photo={hidden ? undefined : person.photo}
        />
        {hidden ? (
          <>
            <Text style={styles.professionHero}>
              {person.showProfession === false ? 'Private role' : person.profession}
            </Text>
            <Text style={styles.name}>Identity hidden</Text>
            {region ? <Text style={styles.location}>{region}</Text> : null}
          </>
        ) : (
          <>
            {person.showProfession !== false ? (
              <Text style={styles.professionHero}>{person.profession}</Text>
            ) : null}
            <Text style={styles.name}>{displayName}</Text>
            {person.location ? <Text style={styles.location}>{person.location}</Text> : null}
          </>
        )}
        <Text style={styles.path}>
          {known ? 'Known' : degreeLabel(person.degree)}
          {person.via ? ` · via ${person.via}` : ''}
          {!hidden && record?.howWeMet
            ? ` · ${record.howWeMet}`
            : !hidden && person.howWeMet
              ? ` · ${person.howWeMet}`
              : ''}
        </Text>
      </View>

      {known ? (
        <View style={styles.block}>
          <Text style={styles.label}>Known</Text>
          <Text style={styles.body}>On your map — confirm together to add them to Circle.</Text>
          <PrimaryButton
            title="Add to my Circle"
            onPress={() =>
              router.push({
                pathname: '/connect',
                params: { personId: person.id, intent: 'circle' },
              })
            }
            style={{ marginTop: 12 }}
          />
        </View>
      ) : null}

      {!hidden && skills.length > 0 ? (
        <View style={styles.block}>
          <Text style={styles.label}>Skills & focus</Text>
          <View style={styles.tags}>
            {skills.map((i) => (
              <View key={i} style={styles.skillTag}>
                <Text style={styles.skillText}>{i}</Text>
              </View>
            ))}
          </View>
        </View>
      ) : null}

      {!hidden && person.bio ? (
        <View style={styles.block}>
          <Text style={styles.label}>About</Text>
          <Text style={styles.body}>{person.bio}</Text>
        </View>
      ) : null}

      {!hidden && social.length > 0 ? (
        <View style={styles.block}>
          <Text style={[styles.label, styles.labelDim]}>Also into</Text>
          <View style={styles.tags}>
            {social.map((i) => (
              <View key={i} style={styles.socialTag}>
                <Text style={styles.socialText}>{i}</Text>
              </View>
            ))}
          </View>
        </View>
      ) : null}

      {first && known ? (
        <View style={styles.block}>
          <Text style={styles.label}>Their connections</Text>
          <Text style={styles.panelHint}>
            Hidden until {firstName} is in your Circle.
          </Text>
          {loadingCircle ? (
            <ActivityIndicator color={Colors.accent} style={{ marginTop: 16 }} />
          ) : (
            (herProfessionals.length
              ? herProfessionals
              : Array.from({ length: 3 }, (_, i) => ({ id: `mask-${i}` }))
            ).map((t) => (
              <View key={t.id} style={styles.pick}>
                <Avatar initials="?" color="#64748B" size={40} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.pickRole}>?</Text>
                  <Text style={styles.pickMeta}>Identity hidden</Text>
                </View>
              </View>
            ))
          )}
        </View>
      ) : null}

      {first && !hidden && !known ? (
        <View style={styles.block}>
          <Text style={styles.label}>Their Direct</Text>
          <Text style={styles.panelHint}>Ask {firstName} for an intro.</Text>
          {loadingCircle ? (
            <ActivityIndicator color={Colors.accent} style={{ marginTop: 16 }} />
          ) : herProfessionals.length === 0 ? (
            <Text style={styles.empty}>Empty for now.</Text>
          ) : (
            herProfessionals.map((t) => {
              const hide = isIdentityHidden(t);
              const role = hide ? privacyPublicLine(t) : t.showProfession === false ? 'Role hidden' : t.profession;
              return (
                <Pressable
                  key={t.id}
                  style={styles.pick}
                  disabled={busy}
                  onPress={() => {
                    setPanel('ask');
                    void run(() => askHerToIntroduce(person, t));
                  }}
                >
                  <Avatar
                    initials={hide ? '?' : t.initials}
                    photo={hide ? undefined : t.photo}
                    color={hide ? '#64748B' : t.color}
                    size={40}
                  />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.pickRole}>{role}</Text>
                    <Text style={styles.pickMeta}>
                      {hide
                        ? `Identity hidden${locationStateAbbr(t.location) ? ` · ${locationStateAbbr(t.location)}` : ''}`
                        : `${t.name}${t.location ? ` · ${t.location}` : ''}`}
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
        {first && !hidden && !known ? (
          <>
            <PrimaryButton
              title="Ask to introduce"
              onPress={() => {
                // Their Direct list above is the picker — jump back to orbit to choose visually.
                router.push({ pathname: '/(tabs)', params: { focus: person.id } });
              }}
            />
            <PrimaryButton
              title="Vouch"
              variant="secondary"
              onPress={() => setPanel(panel === 'help' ? 'none' : 'help')}
            />
            <PrimaryButton
              title={`Intro ${firstName}`}
              variant="ghost"
              onPress={() => setPanel(panel === 'introduce' ? 'none' : 'introduce')}
            />
          </>
        ) : null}

        {second && introApproved ? (
          <PrimaryButton
            title={preferredChannel ? `Message · ${preferredChannel}` : 'Message'}
            onPress={() => void messageTarget()}
          />
        ) : second ? (
          bridges.length > 0 ? (
            bridges.map((bridge) => {
              const first =
                getPerson(bridge.id)?.firstName || bridge.name.split(/\s+/)[0] || 'mutual';
              return (
                <PrimaryButton
                  key={`ask-${bridge.id || bridge.name}`}
                  title={`Ask ${first} to introduce`}
                  onPress={() => {
                    setActiveBridge(bridge);
                    setPanel('ask_second');
                  }}
                />
              );
            })
          ) : (
            <PrimaryButton
              title="Ask to introduce"
              onPress={() => {
                setActiveBridge(null);
                setPanel(panel === 'ask_second' ? 'none' : 'ask_second');
              }}
            />
          )
        ) : null}

        <PrimaryButton
          title={saved ? 'Saved' : 'Save'}
          variant="secondary"
          onPress={() => {
            if (!saved) rememberPerson(person.id);
            else showToast('Already saved');
          }}
        />
      </View>

      {panel === 'ask_second' ? (
        <View style={styles.panel}>
          <Text style={styles.panelTitle}>
            Ask{' '}
            {(activeBridge?.id && getPerson(activeBridge.id)?.firstName) ||
              activeBridge?.name?.split(/\s+/)[0] ||
              person.via?.split(' ')[0] ||
              'mutual'}{' '}
            to introduce
          </Text>
          <TextInput
            value={introNote}
            onChangeText={(t) => setIntroNote(t.slice(0, 50))}
            placeholder="Note"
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

      {panel === 'ask' ? (
        <View style={styles.panel}>
          <Text style={styles.panelTitle}>Who?</Text>
          <Text style={styles.panelHint}>{firstName} approves first.</Text>
          {loadingCircle ? (
            <ActivityIndicator color={Colors.accent} style={{ marginTop: 16 }} />
          ) : herProfessionals.length === 0 ? (
            <Text style={styles.empty}>Empty for now.</Text>
          ) : (
            herProfessionals.map((t) => {
              const hide = isIdentityHidden(t);
              const role = hide ? privacyPublicLine(t) : t.showProfession === false ? 'Role hidden' : t.profession;
              return (
                <Pressable
                  key={t.id}
                  style={styles.pick}
                  disabled={busy}
                  onPress={() => run(() => askHerToIntroduce(person, t))}
                >
                  <Avatar
                    initials={hide ? '?' : t.initials}
                    photo={hide ? undefined : t.photo}
                    color={hide ? '#64748B' : t.color}
                    size={40}
                  />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.pickRole}>{role}</Text>
                    <Text style={styles.pickMeta}>
                      {hide
                        ? `Identity hidden${locationStateAbbr(t.location) ? ` · ${locationStateAbbr(t.location)}` : ''}`
                        : `${t.name}${t.location ? ` · ${t.location}` : ''}`}
                    </Text>
                  </View>
                </Pressable>
              );
            })
          )}
        </View>
      ) : null}

      {panel === 'help' ? (
        <View style={styles.panel}>
          <Text style={styles.panelTitle}>Vouch</Text>
          <TextInput
            value={helpNote}
            onChangeText={setHelpNote}
            placeholder="Note"
            placeholderTextColor={Colors.textMuted}
            style={styles.input}
            multiline
          />
          <PrimaryButton
            title="Send"
            onPress={() => {
              if (!helpNote.trim()) {
                showToast('Add a note');
                return;
              }
              void run(() => offerHelp(person, helpNote));
            }}
          />
        </View>
      ) : null}

      {panel === 'introduce' ? (
        <View style={styles.panel}>
          <Text style={styles.panelTitle}>Intro {firstName} to…</Text>
          {myCircle.length === 0 ? (
            <Text style={styles.empty}>No one yet.</Text>
          ) : (
            myCircle.map((t) => (
              <Pressable
                key={t.id}
                style={styles.pick}
                disabled={busy}
                onPress={() => run(() => introduceHerTo(person, t))}
              >
                <Avatar initials={t.initials} photo={t.photo} color={t.color} size={40} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.pickRole}>{t.profession}</Text>
                  <Text style={styles.pickMeta}>
                    {t.name}
                    {t.location ? ` · ${t.location}` : ''}
                  </Text>
                </View>
              </Pressable>
            ))
          )}
        </View>
      ) : null}
    </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.bg },
  content: { paddingHorizontal: Spacing.xl, paddingTop: 28, paddingBottom: 56, maxWidth: 560, width: '100%', alignSelf: 'center' },
  missing: { flex: 1, backgroundColor: Colors.bg, alignItems: 'center', justifyContent: 'center' },
  hero: { alignItems: 'center', marginBottom: 28, gap: 6 },
  professionHero: {
    color: Colors.accent,
    fontSize: 22,
    fontWeight: '700',
    letterSpacing: -0.4,
    marginTop: 12,
    textAlign: 'center',
  },
  name: { color: Colors.text, fontSize: 18, fontWeight: '600', letterSpacing: -0.3 },
  location: { color: Colors.textMuted, fontSize: 13 },
  path: { color: Colors.cyan, fontSize: 12, fontWeight: '600', marginTop: 8 },
  block: { marginBottom: 20 },
  label: {
    color: Colors.textMuted,
    fontSize: 11,
    letterSpacing: 1.6,
    fontWeight: '700',
    textTransform: 'uppercase',
    marginBottom: 8,
  },
  labelDim: { opacity: 0.7 },
  body: { color: Colors.textSecondary, lineHeight: 22, fontSize: 15 },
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
    opacity: 0.65,
  },
  socialText: { color: Colors.textMuted, fontSize: 11, fontWeight: '500' },
  actions: { gap: 10, marginTop: 8 },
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
  panelHint: { color: Colors.textMuted, fontSize: 13, lineHeight: 19, marginBottom: 4 },
  empty: { color: Colors.textMuted, marginTop: 8 },
  pick: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Colors.border,
  },
  pickRole: { color: Colors.accent, fontWeight: '700', fontSize: 14 },
  pickMeta: { color: Colors.textMuted, fontSize: 12, marginTop: 2 },
  askLink: { color: Colors.cyan, fontSize: 12, fontWeight: '700' },
  input: {
    minHeight: 72,
    borderWidth: 1,
    borderColor: Colors.borderStrong,
    borderRadius: Radii.lg,
    padding: 12,
    color: Colors.text,
    backgroundColor: Colors.bg,
    textAlignVertical: 'top',
  },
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
  charCount: {
    color: Colors.textMuted,
    fontSize: 11,
    textAlign: 'right',
    marginTop: -4,
  },
});
