import React, { useMemo, useState } from 'react';
import { Image, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { KeyboardScreen } from '@/components/KeyboardScreen';
import { LinkedInManualFallback } from '@/components/LinkedInManualFallback';
import { LocationPicker } from '@/components/LocationPicker';
import { Avatar, PrimaryButton } from '@/components/ui';
import { Logo } from '@/components/Logo';
import { defaultAvatar, initialsFromName } from '@/constants/mockData';
import { Colors, Fonts, Radii, Spacing } from '@/constants/theme';
import { useApp } from '@/context/AppContext';
import { api, apiEnabled } from '@/lib/api';
import { getApiToken } from '@/lib/circleAuth';
import { handleFromLinkedInUrl, linkedInProfileUrl } from '@/lib/linkedinHandle';
import { formatPhoneMask } from '@/lib/phoneFormat';

type LinkedInCard = {
  id: string;
  name: string;
  profession: string;
  company?: string;
  location: string;
  interests: string[];
  languages: string[];
  headline: string;
  photoUrl?: string;
  linkedinUrl?: string;
  confidence?: number;
  rationale?: string;
};

type Phase = 'linkedin' | 'details';

function pickPhotoFile(onPicked: (dataUrl: string) => void) {
  if (Platform.OS !== 'web' || typeof document === 'undefined') return;
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = 'image/*';
  input.onchange = () => {
    const file = input.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') onPicked(reader.result);
    };
    reader.readAsDataURL(file);
  };
  input.click();
}

function splitList(raw: string) {
  return raw
    .split(/[,/|]/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function splitName(full: string) {
  const parts = full.trim().split(/\s+/).filter(Boolean);
  return {
    firstName: parts[0] || '',
    lastName: parts.slice(1).join(' ') || '',
  };
}

export default function SetupProfileScreen() {
  const insets = useSafeAreaInsets();
  const { profile, account, updateProfile, updateAccount, completeProfileSetup, showToast } =
    useApp();

  const seeded = splitName(profile.name || '');
  const [phase, setPhase] = useState<Phase>('linkedin');
  const [firstName, setFirstName] = useState(seeded.firstName);
  const [lastName, setLastName] = useState(seeded.lastName);
  const [photo, setPhoto] = useState(profile.photo || defaultAvatar(profile.name || 'you'));
  const [phone, setPhone] = useState(account.phone || '');
  const [location, setLocation] = useState(profile.location || '');
  const [languages, setLanguages] = useState((profile.languages || []).join(', ') || 'English');
  const [interests, setInterests] = useState((profile.interests || []).join(', '));
  const [profession, setProfession] = useState(
    profile.profession && profile.profession !== 'Member' ? profile.profession : ''
  );
  const [company, setCompany] = useState(profile.company || '');
  /** Optional hint for LinkedIn match (company or profession). */
  const [workHint, setWorkHint] = useState(
    profile.company ||
      (profile.profession && profile.profession !== 'Member' ? profile.profession : '') ||
      ''
  );
  const [linkedinHandle, setLinkedinHandle] = useState(profile.linkedinHandle || '');
  const [candidates, setCandidates] = useState<LinkedInCard[]>([]);
  const [pickedId, setPickedId] = useState<string | null>(null);
  const [lookupDone, setLookupDone] = useState(false);
  const [showManualLinkedIn, setShowManualLinkedIn] = useState(false);
  const [showManualForm, setShowManualForm] = useState(false);
  const [lookupBusy, setLookupBusy] = useState(false);
  const [lookupNote, setLookupNote] = useState('');
  const [busy, setBusy] = useState(false);

  const displayName = useMemo(
    () => [firstName, lastName].filter(Boolean).join(' ') || 'You',
    [firstName, lastName]
  );

  const namesReady = firstName.trim().length > 0 && lastName.trim().length > 0;
  const hasMatch = Boolean(pickedId || linkedinHandle);

  const applyCard = (card: LinkedInCard) => {
    setPickedId(card.id);
    setFirstName(card.name.split(/\s+/)[0] || firstName);
    setLastName(card.name.split(/\s+/).slice(1).join(' ') || lastName);
    setProfession(card.profession || card.headline || '');
    setCompany(card.company || '');
    setWorkHint([card.profession || card.headline, card.company].filter(Boolean).join(' · '));
    setLocation(card.location);
    setInterests((card.interests || []).join(', '));
    setLanguages((card.languages || []).join(', ') || languages);
    if (card.photoUrl) setPhoto(card.photoUrl);
    if (card.linkedinUrl) setLinkedinHandle(handleFromLinkedInUrl(card.linkedinUrl));
    setShowManualForm(false);
    setShowManualLinkedIn(false);
    showToast('Applied — confirm details next');
    setPhase('details');
  };

  const applyManualLinkedIn = (handle: string, _url: string) => {
    setLinkedinHandle(handle);
    setPickedId(`manual:${handle}`);
    setCandidates([]);
    setShowManualLinkedIn(false);
    showToast('LinkedIn saved — finish your details');
    setPhase('details');
  };

  const continueManual = () => {
    if (!namesReady) {
      showToast('First and last name are required');
      return;
    }
    if (workHint.trim() && !profession.trim() && !company.trim()) {
      setProfession(workHint.trim());
    }
    setShowManualForm(true);
    setPhase('details');
  };

  const runLinkedInLookup = async () => {
    if (!namesReady) {
      showToast('First and last name are required');
      return;
    }
    if (!apiEnabled) {
      showToast('API not configured');
      return;
    }
    setLookupBusy(true);
    setLookupNote('');
    setCandidates([]);
    setPickedId(null);
    setLookupDone(false);
    setShowManualForm(false);
    try {
      const hint = workHint.trim();
      const token = (await getApiToken()) || undefined;
      const res = await api.linkedInLookup(
        {
          firstName: firstName.trim(),
          lastName: lastName.trim(),
          profession: profession.trim() || hint,
          company: company.trim() || hint,
          location: location.trim(),
        },
        token
      );
      if (!res.ok) {
        showToast(res.error || 'Lookup failed');
        setLookupNote(res.error || 'Lookup failed');
        setLookupDone(true);
        setShowManualLinkedIn(true);
        return;
      }
      setLookupNote(res.warning || '');
      setCandidates(res.candidates || []);
      setLookupDone(true);
      if (!(res.candidates || []).length) {
        setShowManualLinkedIn(true);
        showToast('No match — enter LinkedIn or fill out manually');
      } else {
        setShowManualLinkedIn(false);
      }
    } finally {
      setLookupBusy(false);
    }
  };

  const finish = async (opts?: { skip?: boolean }) => {
    if (busy) return;
    if (!opts?.skip && !namesReady) {
      showToast('First and last name are required');
      setPhase('linkedin');
      return;
    }
    setBusy(true);
    try {
      if (!opts?.skip) {
        const nextProfession = profession.trim() || (workHint.trim() && !company.trim() ? workHint.trim() : '');
        const nextCompany = company.trim() || '';
        updateAccount({ phone: phone.trim() });
        updateProfile({
          name: displayName,
          photo,
          location: location.trim(),
          profession: nextProfession,
          company: nextCompany,
          linkedinHandle: linkedinHandle.trim(),
          interests: splitList(interests),
          languages: splitList(languages),
        });
      }
      await completeProfileSetup();
      router.replace('/layers-intro');
    } finally {
      setBusy(false);
    }
  };

  return (
    <KeyboardScreen
      style={[styles.screen, { paddingTop: insets.top + 8 }]}
      contentContainerStyle={[
        styles.content,
        { paddingBottom: Math.max(insets.bottom, 16) + 24 },
      ]}
    >
      <View style={styles.topRow}>
        <Logo size={28} />
        <Pressable onPress={() => void finish({ skip: true })} hitSlop={10}>
          <Text style={styles.skip}>Skip</Text>
        </Pressable>
      </View>

      <Text style={styles.title}>Make this you</Text>
      <Text style={styles.subtitle}>
        Start with LinkedIn — confirm a match, then finish the rest.
      </Text>

      {/* 1) Find me on LinkedIn — primary entry (before names) */}
      <View style={styles.heroBlock}>
        <View style={styles.heroHeader}>
          <Ionicons name="logo-linkedin" size={22} color={Colors.accent} />
          <Text style={styles.heroTitle}>Find me on LinkedIn</Text>
        </View>
        <Text style={styles.heroBody}>
          Paste your LinkedIn URL or username first. Names below are only needed if you search by
          name — nothing saves until you confirm.
        </Text>

        <LinkedInManualFallback
          key={`manual-top-${showManualLinkedIn}`}
          initiallyOpen
          onConfirm={applyManualLinkedIn}
        />

        {/* 2) Names demoted below LinkedIn */}
        <View style={styles.row2}>
          <View style={{ flex: 1 }}>
            <Field
              label="First name"
              value={firstName}
              onChangeText={setFirstName}
              placeholder="Required"
              required
            />
          </View>
          <View style={{ flex: 1 }}>
            <Field
              label="Last name"
              value={lastName}
              onChangeText={setLastName}
              placeholder="Required"
              required
            />
          </View>
        </View>

        {/* 3) Optional company / profession for matching */}
        <Field
          label="Company or profession"
          value={workHint}
          onChangeText={setWorkHint}
          placeholder="Optional — helps match the right profile"
        />

        <PrimaryButton
          title={lookupBusy ? 'Looking up…' : 'Search LinkedIn by name'}
          onPress={() => void runLinkedInLookup()}
          disabled={lookupBusy || !namesReady}
          style={{ marginTop: 4 }}
        />
        {!namesReady ? (
          <Text style={styles.hint}>Add first and last name to search by name.</Text>
        ) : null}
        {lookupNote ? <Text style={styles.hint}>{lookupNote}</Text> : null}

        {/* 4) Match cards */}
        {candidates.length > 1 ? (
          <Text style={styles.matchCount}>
            {candidates.length} possible matches — pick yours
          </Text>
        ) : candidates.length === 1 ? (
          <Text style={styles.matchCount}>Is this you?</Text>
        ) : null}

        {candidates.map((card) => {
          const selected = pickedId === card.id;
          const work = [card.profession || card.headline, card.company]
            .filter(Boolean)
            .join(' · ');
          return (
            <View key={card.id} style={[styles.card, selected && styles.cardOn]}>
              <View style={styles.cardTop}>
                {card.photoUrl ? (
                  <Image source={{ uri: card.photoUrl }} style={styles.cardPhoto} />
                ) : (
                  <View style={[styles.cardPhoto, styles.cardPhotoEmpty]}>
                    <Text style={styles.cardPhotoTxt}>
                      {(card.name[0] || '?').toUpperCase()}
                    </Text>
                  </View>
                )}
                <View style={styles.cardBody}>
                  <Text style={styles.cardName} numberOfLines={1}>
                    {card.name}
                  </Text>
                  {work ? (
                    <Text style={styles.cardRole} numberOfLines={1}>
                      {work}
                    </Text>
                  ) : null}
                  {card.location ? (
                    <Text style={styles.cardMeta} numberOfLines={1}>
                      {card.location}
                    </Text>
                  ) : null}
                  {card.rationale ? (
                    <Text style={styles.cardWhy} numberOfLines={2}>
                      {card.rationale}
                    </Text>
                  ) : null}
                </View>
              </View>
              <Pressable
                style={[styles.choiceBtn, styles.choiceYes]}
                onPress={() => applyCard(card)}
              >
                <Text style={styles.choiceYesTxt}>This is me</Text>
              </Pressable>
            </View>
          );
        })}

        {phase === 'linkedin' && !hasMatch ? (
          <Pressable onPress={continueManual} style={styles.manualLink}>
            <Text style={styles.manualLinkTxt}>
              {lookupDone && candidates.length === 0
                ? 'No match — fill out my profile manually'
                : 'Skip LinkedIn — fill out manually'}
            </Text>
          </Pressable>
        ) : null}

        {linkedinHandle ? (
          <Text style={styles.hint}>LinkedIn · {linkedInProfileUrl(linkedinHandle)}</Text>
        ) : null}
      </View>

      {/* Details phase — after match or manual path */}
      {(phase === 'details' || hasMatch || showManualForm) && (
        <View style={styles.detailsBlock}>
          <Text style={styles.sectionTitle}>Your details</Text>
          <Text style={styles.hint}>
            Prefill stays editable. Add anything LinkedIn didn’t cover.
          </Text>

          <View style={styles.photoRow}>
            <Avatar
              initials={initialsFromName(displayName)}
              photo={photo}
              color={Colors.accent}
              size={72}
              glow
            />
            <Pressable
              style={styles.secondaryBtn}
              onPress={() => {
                if (Platform.OS === 'web') {
                  pickPhotoFile((uri) => {
                    setPhoto(uri);
                    showToast('Photo selected');
                  });
                } else {
                  setPhoto(defaultAvatar(`${displayName}-${Date.now()}`));
                  showToast('Avatar set');
                }
              }}
            >
              <Ionicons name="camera-outline" size={16} color={Colors.accent} />
              <Text style={styles.secondaryBtnTxt}>Photo</Text>
            </Pressable>
          </View>

          {showManualForm || !hasMatch ? (
            <>
              <Field
                label="Profession"
                value={profession}
                onChangeText={setProfession}
                placeholder="e.g. Product designer"
              />
              <Field
                label="Company"
                value={company}
                onChangeText={setCompany}
                placeholder="e.g. Stripe"
              />
            </>
          ) : (
            <>
              {profession ? (
                <Text style={styles.filledLine}>
                  Profession · {profession}
                </Text>
              ) : null}
              {company ? <Text style={styles.filledLine}>Company · {company}</Text> : null}
              <Pressable
                onPress={() => setShowManualForm(true)}
                hitSlop={8}
                style={{ marginBottom: 8 }}
              >
                <Text style={styles.manualLinkTxt}>Edit profession or company</Text>
              </Pressable>
            </>
          )}

          <LocationPicker value={location} onChange={setLocation} />
          <Field
            label="Phone"
            value={phone}
            onChangeText={(t) => setPhone(formatPhoneMask(t))}
            placeholder="(555) 000-0000"
            keyboardType="phone-pad"
          />
          <Field
            label="Languages"
            value={languages}
            onChangeText={setLanguages}
            placeholder="Languages"
          />
          <Field
            label="Interests"
            value={interests}
            onChangeText={setInterests}
            placeholder="Interests"
          />

          <PrimaryButton
            title={busy ? 'Saving…' : 'Continue'}
            onPress={() => void finish()}
            disabled={busy}
            style={{ marginTop: 8 }}
          />
        </View>
      )}
    </KeyboardScreen>
  );
}

function Field({
  label,
  value,
  onChangeText,
  placeholder,
  keyboardType,
  required,
}: {
  label: string;
  value: string;
  onChangeText: (t: string) => void;
  placeholder?: string;
  keyboardType?: 'default' | 'phone-pad';
  required?: boolean;
}) {
  return (
    <View style={styles.field}>
      <Text style={styles.label}>
        {label}
        {required ? ' *' : ''}
      </Text>
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={Colors.textMuted}
        style={styles.input}
        keyboardType={keyboardType}
        autoCapitalize="sentences"
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.bg },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.lg,
    marginBottom: 8,
  },
  skip: { color: Colors.textMuted, fontSize: 13, fontWeight: '600' },
  content: { paddingHorizontal: Spacing.lg, gap: 4 },
  title: {
    color: Colors.text,
    fontFamily: Fonts.serifBold,
    fontSize: 28,
    letterSpacing: -0.5,
    marginBottom: 6,
  },
  subtitle: {
    color: Colors.textSecondary,
    fontSize: 14,
    lineHeight: 20,
    marginBottom: 16,
  },
  heroBlock: {
    borderRadius: Radii.xl,
    borderWidth: 1,
    borderColor: 'rgba(196,165,116,0.35)',
    backgroundColor: Colors.bgCard,
    padding: 14,
    gap: 8,
    marginBottom: 18,
  },
  heroHeader: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  heroTitle: {
    color: Colors.text,
    fontSize: 17,
    fontWeight: '700',
    letterSpacing: -0.2,
  },
  heroBody: { color: Colors.textSecondary, fontSize: 13, lineHeight: 18, marginBottom: 4 },
  detailsBlock: { gap: 4, marginBottom: 8 },
  sectionTitle: {
    color: Colors.text,
    fontSize: 16,
    fontWeight: '700',
    marginBottom: 4,
  },
  filledLine: {
    color: Colors.textSecondary,
    fontSize: 13,
    marginBottom: 4,
  },
  block: { marginBottom: 14, gap: 8 },
  label: {
    color: Colors.textMuted,
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1.2,
    textTransform: 'uppercase',
    marginBottom: 6,
  },
  hint: { color: Colors.textMuted, fontSize: 12, lineHeight: 17 },
  photoRow: { flexDirection: 'row', alignItems: 'center', gap: 14, marginBottom: 14, marginTop: 8 },
  row2: { flexDirection: 'row', gap: 10 },
  secondaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: Radii.lg,
    borderWidth: 1,
    borderColor: 'rgba(196,165,116,0.4)',
    backgroundColor: Colors.bgElevated,
  },
  secondaryBtnTxt: { color: Colors.accent, fontSize: 13, fontWeight: '600' },
  matchCount: {
    color: Colors.textMuted,
    fontSize: 12,
    fontWeight: '600',
    marginTop: 2,
  },
  card: {
    borderRadius: Radii.xl,
    borderWidth: 1,
    borderColor: Colors.borderStrong,
    backgroundColor: Colors.bgElevated,
    padding: 12,
    gap: 4,
  },
  cardOn: {
    borderColor: 'rgba(196,165,116,0.55)',
    backgroundColor: Colors.accentSoft,
  },
  cardTop: { flexDirection: 'row', gap: 12, alignItems: 'flex-start' },
  cardPhoto: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: Colors.bgElevated,
  },
  cardPhotoEmpty: { alignItems: 'center', justifyContent: 'center' },
  cardPhotoTxt: { color: Colors.accent, fontWeight: '800', fontSize: 16 },
  cardBody: { flex: 1, minWidth: 0, gap: 2 },
  cardName: { color: Colors.text, fontSize: 15, fontWeight: '700' },
  cardRole: { color: Colors.accent, fontSize: 13, fontWeight: '600' },
  cardMeta: { color: Colors.textSecondary, fontSize: 12 },
  cardWhy: { color: Colors.textMuted, fontSize: 11, marginTop: 2, lineHeight: 15 },
  choiceBtn: {
    marginTop: 10,
    paddingVertical: 10,
    borderRadius: Radii.lg,
    alignItems: 'center',
    borderWidth: 1,
  },
  choiceYes: {
    backgroundColor: Colors.accentSoft,
    borderColor: 'rgba(196,165,116,0.5)',
  },
  choiceYesTxt: { color: Colors.accent, fontWeight: '700', fontSize: 13 },
  manualLink: { paddingVertical: 10, alignItems: 'center' },
  manualLinkTxt: {
    color: Colors.accent,
    fontSize: 13,
    fontWeight: '600',
    textAlign: 'center',
  },
  field: { marginBottom: 12 },
  input: {
    borderWidth: 1,
    borderColor: Colors.borderStrong,
    backgroundColor: Colors.bgElevated,
    borderRadius: Radii.lg,
    paddingHorizontal: 14,
    paddingVertical: 12,
    color: Colors.text,
    fontSize: 15,
  },
});
