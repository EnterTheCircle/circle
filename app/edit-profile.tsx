import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { KeyboardScreen } from '@/components/KeyboardScreen';
import { LocationPicker } from '@/components/LocationPicker';
import { DobField } from '@/components/DobField';
import { Avatar, Input, PrimaryButton } from '@/components/ui';
import { Colors, Fonts, Spacing } from '@/constants/theme';
import { useApp } from '@/context/AppContext';
import { initialsFromName } from '@/constants/mockData';
import {
  formatOpenTo,
  hasOpenFloor,
  OPEN_FLOOR_LABEL,
  OPEN_TO_OPTIONS,
  parseOpenTo,
} from '@/lib/openTo';
import { pickProfilePhoto } from '@/lib/pickProfilePhoto';
import { toShareablePhoto } from '@/lib/avatars';
import {
  LIMITS,
  derivedInitials,
  nameNeedsInitials,
} from '@/lib/inputLimits';
import { validateProfileFields } from '@/lib/profileFields';
import { api, apiEnabled } from '@/lib/api';
import { getApiToken } from '@/lib/circleAuth';
import { canonicalPlace } from '@/lib/places';
import { normalizeDobIso } from '@/lib/dob';

function splitName(full: string) {
  const parts = full.trim().split(/\s+/).filter(Boolean);
  return { first: parts[0] || '', last: parts.slice(1).join(' ') || '' };
}

export default function EditProfile() {
  const { profile, updateProfile, updateAccount, showToast, firstMutualLanded } = useApp();
  const router = useRouter();
  const seeded = splitName(profile.name);
  const [firstName, setFirstName] = useState(seeded.first);
  const [lastName, setLastName] = useState(seeded.last);
  const [location, setLocation] = useState(profile.location);
  const [profession, setProfession] = useState(
    profile.profession && profile.profession !== 'Member' ? profile.profession : ''
  );
  const [company, setCompany] = useState(profile.company || '');
  const [pronouns, setPronouns] = useState(profile.pronouns || '');
  const [interests, setInterests] = useState(
    Array.isArray(profile.interests) ? profile.interests.join(', ') : ''
  );
  const [photo, setPhoto] = useState(profile.photo);
  const [openChips, setOpenChips] = useState<string[]>(() => parseOpenTo(profile.openTo));
  const [openFloor, setOpenFloor] = useState(() => hasOpenFloor(profile.openTo));
  const [dateOfBirth, setDateOfBirth] = useState('');
  const [orbitInitials, setOrbitInitials] = useState(
    profile.orbitInitials || derivedInitials(seeded.first, seeded.last)
  );
  const [busy, setBusy] = useState(false);
  const [saveError, setSaveError] = useState('');
  const dobValue = dateOfBirth || normalizeDobIso(profile.dateOfBirth);
  const [ownTopics, setOwnTopics] = useState<{ enabled: boolean; labels: string[] }>({
    enabled: false,
    labels: [],
  });

  useEffect(() => {
    if (!apiEnabled) return;
    let cancelled = false;
    void (async () => {
      const token = await getApiToken();
      if (!token) return;
      const res = await api.customTopics(token);
      if (!cancelled && res.ok) {
        setOwnTopics({ enabled: res.enabled, labels: res.topics.map((t) => t.label) });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const name = useMemo(
    () => [firstName, lastName].filter(Boolean).join(' '),
    [firstName, lastName]
  );

  return (
    <KeyboardScreen
      style={styles.screen}
      contentContainerStyle={{ padding: Spacing.lg, paddingBottom: 40 }}
    >
      <View style={styles.photoBlock}>
        <Avatar initials={initialsFromName(name || 'You')} photo={photo} color={Colors.accent} size={88} glow />
        <Pressable
          onPress={() => {
            void (async () => {
              const uri = await pickProfilePhoto((m) => showToast(m, { tone: 'error' }));
              if (!uri) return;
              const share = (await toShareablePhoto(uri)) || uri;
              setPhoto(share);
              showToast('Photo selected');
            })();
          }}
        >
          <Text style={styles.photoLink}>Photo</Text>
        </Pressable>
      </View>

      <Field
        label="First name *"
        value={firstName}
        onChangeText={(t) => {
          setFirstName(t);
          if (!profile.orbitInitials) setOrbitInitials(derivedInitials(t, lastName));
        }}
        maxLength={LIMITS.firstName}
        autoComplete="given-name"
        textContentType="givenName"
        autoCapitalize="words"
      />
      <Field
        label="Last name *"
        value={lastName}
        onChangeText={(t) => {
          setLastName(t);
          if (!profile.orbitInitials) setOrbitInitials(derivedInitials(firstName, t));
        }}
        maxLength={LIMITS.lastName}
        autoComplete="family-name"
        textContentType="familyName"
        autoCapitalize="words"
      />
      {nameNeedsInitials(firstName) ? (
        <Field
          label="Orbit initials"
          value={orbitInitials}
          onChangeText={(t) => setOrbitInitials(t.replace(/[^a-zA-Z]/g, '').toUpperCase())}
          placeholder={derivedInitials(firstName, lastName) || 'SK'}
          maxLength={LIMITS.initials}
          autoCapitalize="characters"
          autoCorrect={false}
        />
      ) : null}
      <DobField
        value={dobValue}
        onChange={(iso) => {
          setDateOfBirth(iso);
          setSaveError('');
        }}
      />
      <LocationPicker value={location} onChange={setLocation} label="Location *" />
      <Field
        label="Profession *"
        value={profession}
        onChangeText={setProfession}
        placeholder="Role"
        maxLength={LIMITS.profession}
        autoComplete="organization-title"
        textContentType="jobTitle"
        autoCapitalize="words"
      />
      <Field
        label="Company (optional)"
        value={company}
        onChangeText={setCompany}
        placeholder="Company"
        maxLength={LIMITS.company}
        autoComplete="organization"
        textContentType="organizationName"
        autoCapitalize="words"
      />
      <Field
        label="Pronouns (optional)"
        value={pronouns}
        onChangeText={setPronouns}
        placeholder="she/her"
        maxLength={LIMITS.pronouns}
        autoCapitalize="none"
      />
      <Field
        label="Interests (optional)"
        value={interests}
        onChangeText={setInterests}
        maxLength={LIMITS.interests}
        autoCapitalize="words"
      />
      {firstMutualLanded ? (
      <View style={styles.reachCard}>
        <Text style={styles.reachKicker}>Circle Pulse</Text>
        <Text style={styles.reachTitle}>Open to</Text>
        <Text style={styles.reachSub}>People can write to you about these.</Text>
        {OPEN_TO_OPTIONS.map((o, index) => {
          const on = openChips.includes(o.id);
          return (
            <Pressable
              key={o.id}
              onPress={() =>
                setOpenChips((prev) =>
                  prev.includes(o.id) ? prev.filter((x) => x !== o.id) : [...prev, o.id]
                )
              }
              style={[styles.topicRow, index === 0 && styles.topicRowFirst]}
              accessibilityRole="button"
              accessibilityState={{ selected: on }}
            >
              <Text style={[styles.topicLabel, on && styles.topicLabelOn]}>{o.label}</Text>
              <View style={[styles.topicMark, on && styles.topicMarkOn]}>
                {on ? <Ionicons name="checkmark" size={14} color={Colors.bg} /> : null}
              </View>
            </Pressable>
          );
        })}
        <Pressable
          onPress={() => setOpenFloor((v) => !v)}
          style={styles.floorRow}
          accessibilityRole="switch"
          accessibilityState={{ checked: openFloor }}
        >
          <View style={styles.floorCopy}>
            <Text style={styles.floorTitle}>{OPEN_FLOOR_LABEL}</Text>
            <Text style={styles.floorHint}>Any topic, with no check.</Text>
          </View>
          <View style={[styles.floorToggle, openFloor && styles.floorToggleOn]}>
            <View style={[styles.floorKnob, openFloor && styles.floorKnobOn]} />
          </View>
        </Pressable>
        {ownTopics.enabled ? (
          <Pressable
            onPress={() => router.push('/open-to-topics')}
            style={styles.floorRow}
            accessibilityRole="button"
            accessibilityLabel="Your own topics"
          >
            <View style={styles.floorCopy}>
              <Text style={styles.floorTitle}>Your own topics</Text>
              <Text style={styles.floorHint} numberOfLines={2}>
                {ownTopics.labels.length
                  ? ownTopics.labels.join(' · ')
                  : 'Say in your own words what people can write about.'}
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={Colors.textMuted} />
          </Pressable>
        ) : null}
      </View>
      ) : null}

      {saveError ? <Text style={styles.saveError}>{saveError}</Text> : null}

      <PrimaryButton
        title={busy ? 'Saving…' : 'Save'}
        disabled={busy}
        onPress={() => {
          void (async () => {
            if (busy) return;
            setSaveError('');
            setBusy(true);
            try {
              // Resolve location from the picker draft before validate (Save can beat blur).
              const resolvedLocation = canonicalPlace(location);
              if (resolvedLocation !== location) setLocation(resolvedLocation);

              const sharePhoto = (await toShareablePhoto(photo)) || '';
              const checked = validateProfileFields({
                firstName,
                lastName,
                location: resolvedLocation,
                profession,
                company,
                pronouns,
                interests,
                photo: sharePhoto || undefined,
                dateOfBirth: dobValue,
              });
              if (!checked.ok) {
                setSaveError(checked.error);
                showToast(checked.error, { tone: 'error' });
                return;
              }
              const openTo = formatOpenTo(openChips, { openFloor });
              updateAccount({
                contactChannel: 'mycircle',
                contactHandle: '',
              });
              // Only re-upload photo when it changed — big data URLs hang Save.
              const nextPhoto = checked.photo || sharePhoto || '';
              const photoChanged = !!nextPhoto && nextPhoto !== (profile.photo || '');
              const saved = await updateProfile({
                name: checked.name,
                location: checked.location,
                profession: checked.profession,
                company: checked.company,
                pronouns: checked.pronouns,
                ...(photoChanged ? { photo: nextPhoto } : {}),
                interests: checked.interests,
                dateOfBirth: checked.dateOfBirth,
                openTo,
                orbitInitials: nameNeedsInitials(checked.firstName)
                  ? (orbitInitials || derivedInitials(checked.firstName, checked.lastName)).slice(
                      0,
                      LIMITS.initials
                    )
                  : '',
                contactChannel: 'mycircle',
                contactHandle: '',
              });
              if (!saved.ok) {
                const msg = saved.error || 'Could not save profile. Try again.';
                setSaveError(msg);
                showToast(msg, { tone: 'error' });
                if (/sign in again/i.test(saved.error || '')) {
                  router.replace('/signup');
                }
                return;
              }
              showToast('Saved');
              if (router.canGoBack()) router.back();
              else router.replace('/(tabs)/profile');
            } catch (err) {
              const msg =
                err instanceof Error && err.message
                  ? err.message
                  : 'Could not save profile. Try again.';
              setSaveError(msg);
              showToast(msg, { tone: 'error' });
            } finally {
              setBusy(false);
            }
          })();
        }}
      />
    </KeyboardScreen>
  );
}

function Field({
  label,
  value,
  onChangeText,
  placeholder,
  maxLength,
  autoComplete,
  textContentType,
  autoCapitalize,
  autoCorrect,
  multiline,
}: {
  label: string;
  value: string;
  onChangeText: (t: string) => void;
  placeholder?: string;
  maxLength?: number;
  autoComplete?: React.ComponentProps<typeof Input>['autoComplete'];
  textContentType?: React.ComponentProps<typeof Input>['textContentType'];
  autoCapitalize?: React.ComponentProps<typeof Input>['autoCapitalize'];
  autoCorrect?: boolean;
  multiline?: boolean;
}) {
  return (
    <View style={{ marginBottom: 12 }}>
      <Text style={styles.label}>{label}</Text>
      <Input
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        maxLength={maxLength}
        autoComplete={autoComplete}
        textContentType={textContentType}
        autoCapitalize={autoCapitalize}
        autoCorrect={autoCorrect}
        multiline={multiline}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.bg },
  photoBlock: { alignItems: 'center', marginBottom: 18, gap: 8 },
  photoLink: { color: Colors.accent, fontWeight: '700', fontSize: 13 },
  reachCard: {
    marginTop: 8,
    marginBottom: 18,
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: 8,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: 'rgba(214, 180, 119, 0.22)',
    backgroundColor: '#141210',
  },
  reachKicker: {
    color: Colors.accent,
    fontFamily: Fonts.sansSemi,
    fontSize: 11,
    letterSpacing: 0.6,
    textTransform: 'uppercase',
  },
  reachTitle: {
    color: Colors.text,
    fontFamily: Fonts.serifBold,
    fontSize: 22,
    letterSpacing: -0.3,
    marginTop: 4,
  },
  reachSub: {
    color: Colors.textSecondary,
    fontFamily: Fonts.sans,
    fontSize: 13,
    lineHeight: 18,
    marginTop: 4,
    marginBottom: 8,
  },
  topicRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingVertical: 13,
    borderTopWidth: 1,
    borderTopColor: 'rgba(244, 240, 232, 0.06)',
  },
  topicRowFirst: {
    borderTopWidth: 0,
  },
  topicLabel: {
    flex: 1,
    color: Colors.textSecondary,
    fontFamily: Fonts.sans,
    fontSize: 15,
  },
  topicLabelOn: {
    color: Colors.text,
    fontFamily: Fonts.sansMedium,
  },
  topicMark: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 1,
    borderColor: 'rgba(244, 240, 232, 0.16)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  topicMarkOn: {
    backgroundColor: Colors.accent,
    borderColor: Colors.accent,
  },
  floorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginTop: 4,
    paddingTop: 14,
    paddingBottom: 10,
    borderTopWidth: 1,
    borderTopColor: 'rgba(214, 180, 119, 0.16)',
  },
  floorCopy: { flex: 1 },
  floorTitle: {
    color: Colors.text,
    fontFamily: Fonts.sansMedium,
    fontSize: 15,
  },
  floorHint: {
    color: Colors.textMuted,
    fontFamily: Fonts.sans,
    fontSize: 12,
    marginTop: 2,
  },
  floorToggle: {
    width: 44,
    height: 26,
    borderRadius: 13,
    padding: 3,
    backgroundColor: 'rgba(244, 240, 232, 0.1)',
    justifyContent: 'center',
  },
  floorToggleOn: {
    backgroundColor: Colors.accent,
  },
  floorKnob: {
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: Colors.textSecondary,
  },
  floorKnobOn: {
    alignSelf: 'flex-end',
    backgroundColor: Colors.bg,
  },
  label: {
    color: Colors.textMuted,
    fontSize: 11,
    letterSpacing: 0.6,
    fontWeight: '700',
    marginBottom: 8,
  },
  saveError: {
    color: Colors.danger,
    fontSize: 13,
    lineHeight: 18,
    marginBottom: 10,
  },
});
