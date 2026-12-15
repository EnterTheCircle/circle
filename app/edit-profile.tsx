import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useRouter } from 'expo-router';
import { KeyboardScreen } from '@/components/KeyboardScreen';
import { LocationPicker } from '@/components/LocationPicker';
import { Avatar, Chip, Input, PrimaryButton } from '@/components/ui';
import { ContactPreference } from '@/components/ContactPreference';
import { Colors, Spacing } from '@/constants/theme';
import { useApp } from '@/context/AppContext';
import { initialsFromName } from '@/constants/mockData';
import {
  formatOpenTo,
  hasOpenFloor,
  OPEN_FLOOR_HINT,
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
import { composeDobIso, parseDobIso, type DobParts } from '@/lib/dob';

function splitName(full: string) {
  const parts = full.trim().split(/\s+/).filter(Boolean);
  return { first: parts[0] || '', last: parts.slice(1).join(' ') || '' };
}

export default function EditProfile() {
  const { profile, account, updateProfile, updateAccount, showToast } = useApp();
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
  const [interests, setInterests] = useState(profile.interests.join(', '));
  const [photo, setPhoto] = useState(profile.photo);
  const [openChips, setOpenChips] = useState<string[]>(() => parseOpenTo(profile.openTo));
  const [openFloor, setOpenFloor] = useState(() => hasOpenFloor(profile.openTo));
  const [dob, setDob] = useState<DobParts>(() => parseDobIso(profile.dateOfBirth));
  const [orbitInitials, setOrbitInitials] = useState(
    profile.orbitInitials || derivedInitials(seeded.first, seeded.last)
  );
  const [busy, setBusy] = useState(false);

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
              const uri = await pickProfilePhoto();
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
      <Text style={styles.label}>Date of birth *</Text>
      <View style={styles.dobRow}>
        <TextInput
          value={dob.month}
          onChangeText={(t) =>
            setDob((p) => ({ ...p, month: t.replace(/\D/g, '').slice(0, 2) }))
          }
          placeholder="MM"
          placeholderTextColor={Colors.textMuted}
          keyboardType="number-pad"
          maxLength={2}
          style={[styles.dobInput]}
          accessibilityLabel="Birth month"
        />
        <TextInput
          value={dob.day}
          onChangeText={(t) =>
            setDob((p) => ({ ...p, day: t.replace(/\D/g, '').slice(0, 2) }))
          }
          placeholder="DD"
          placeholderTextColor={Colors.textMuted}
          keyboardType="number-pad"
          maxLength={2}
          style={[styles.dobInput]}
          accessibilityLabel="Birth day"
        />
        <TextInput
          value={dob.year}
          onChangeText={(t) =>
            setDob((p) => ({ ...p, year: t.replace(/\D/g, '').slice(0, 4) }))
          }
          placeholder="YYYY"
          placeholderTextColor={Colors.textMuted}
          keyboardType="number-pad"
          maxLength={4}
          style={[styles.dobYear]}
          accessibilityLabel="Birth year"
        />
      </View>
      <Text style={styles.dobHint}>Private · 18+</Text>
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
      <Text style={styles.label}>Open to</Text>
      <View style={styles.chips}>
        {OPEN_TO_OPTIONS.map((o) => {
          const on = openChips.includes(o.id);
          return (
            <Chip
              key={o.id}
              label={o.label}
              active={on}
              onPress={() =>
                setOpenChips((prev) =>
                  prev.includes(o.id) ? prev.filter((x) => x !== o.id) : [...prev, o.id]
                )
              }
            />
          );
        })}
      </View>
      <Chip
        label={OPEN_FLOOR_LABEL}
        active={openFloor}
        onPress={() => setOpenFloor((v) => !v)}
      />
      <Text style={styles.hint}>{OPEN_FLOOR_HINT}</Text>

      <ContactPreference />

      <PrimaryButton
        title={busy ? 'Saving…' : 'Save'}
        disabled={busy}
        onPress={() => {
          void (async () => {
            if (busy) return;
            const sharePhoto = (await toShareablePhoto(photo)) || photo;
            const checked = validateProfileFields({
              firstName,
              lastName,
              location,
              profession,
              company,
              pronouns,
              interests,
              photo: sharePhoto || undefined,
              dateOfBirth: composeDobIso(dob),
            });
            if (!checked.ok) {
              showToast(checked.error);
              return;
            }
            setBusy(true);
            try {
              const openTo = formatOpenTo(openChips, { openFloor });
              updateAccount({
                contactChannel: 'mycircle',
                contactHandle: '',
              });
              const ok = await updateProfile({
                name: checked.name,
                location: checked.location,
                profession: checked.profession,
                company: checked.company,
                pronouns: checked.pronouns,
                photo: checked.photo || sharePhoto,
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
              if (!ok) return;
              showToast('Saved');
              router.back();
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
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 10 },
  hint: {
    color: Colors.textMuted,
    fontSize: 12,
    lineHeight: 16,
    marginTop: 8,
    marginBottom: 18,
  },
  dobRow: { flexDirection: 'row', gap: 8, marginBottom: 4 },
  dobInput: {
    flex: 1,
    borderWidth: 1,
    borderColor: Colors.borderStrong,
    backgroundColor: Colors.bgElevated,
    borderRadius: 12,
    paddingVertical: 12,
    paddingHorizontal: 10,
    color: Colors.text,
    fontSize: 15,
    textAlign: 'center',
  },
  dobYear: {
    flex: 1.4,
    borderWidth: 1,
    borderColor: Colors.borderStrong,
    backgroundColor: Colors.bgElevated,
    borderRadius: 12,
    paddingVertical: 12,
    paddingHorizontal: 10,
    color: Colors.text,
    fontSize: 15,
    textAlign: 'center',
  },
  dobHint: {
    color: Colors.textMuted,
    fontSize: 11,
    marginBottom: 12,
  },
  label: {
    color: Colors.textMuted,
    fontSize: 11,
    letterSpacing: 1.2,
    fontWeight: '700',
    marginBottom: 8,
  },
});
