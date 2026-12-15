import React, { useMemo, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { KeyboardScreen } from '@/components/KeyboardScreen';
import { LocationPicker } from '@/components/LocationPicker';
import { Avatar, Chip, PrimaryButton } from '@/components/ui';
import { ContactPreference } from '@/components/ContactPreference';
import { Logo } from '@/components/Logo';
import { defaultAvatar, initialsFromName } from '@/constants/mockData';
import { Colors, Fonts, Radii, Spacing } from '@/constants/theme';
import { useApp } from '@/context/AppContext';
import { hasRealPhoto, toShareablePhoto } from '@/lib/avatars';
import { formatPhoneMask } from '@/lib/phoneFormat';
import { pickProfilePhoto } from '@/lib/pickProfilePhoto';
import {
  formatOpenTo,
  hasOpenFloor,
  OPEN_FLOOR_HINT,
  OPEN_FLOOR_LABEL,
  OPEN_TO_OPTIONS,
  parseOpenTo,
} from '@/lib/openTo';
import { LIMITS, derivedInitials, nameNeedsInitials } from '@/lib/inputLimits';
import { validateProfileFields } from '@/lib/profileFields';
import { composeDobIso, parseDobIso, type DobParts } from '@/lib/dob';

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
  const [firstName, setFirstName] = useState(seeded.firstName);
  const [lastName, setLastName] = useState(seeded.lastName);
  const [photo, setPhoto] = useState(
    hasRealPhoto(profile.photo) ? profile.photo : defaultAvatar()
  );
  const [phone, setPhone] = useState(account.phone || '');
  const [location, setLocation] = useState(profile.location || '');
  const [languages, setLanguages] = useState((profile.languages || []).join(', ') || 'English');
  const [interests, setInterests] = useState((profile.interests || []).join(', '));
  const [profession, setProfession] = useState(
    profile.profession && profile.profession !== 'Member' ? profile.profession : ''
  );
  const [company, setCompany] = useState(profile.company || '');
  const [pronouns, setPronouns] = useState(profile.pronouns || '');
  const [busy, setBusy] = useState(false);
  const [openChips, setOpenChips] = useState<string[]>(() => parseOpenTo(profile.openTo));
  const [openFloor, setOpenFloor] = useState(() => hasOpenFloor(profile.openTo));
  const [dob, setDob] = useState<DobParts>(() => parseDobIso(profile.dateOfBirth));
  const [orbitInitials, setOrbitInitials] = useState(
    profile.orbitInitials || derivedInitials(seeded.firstName, seeded.lastName)
  );

  const displayName = useMemo(
    () => [firstName, lastName].filter(Boolean).join(' ') || 'You',
    [firstName, lastName]
  );

  const finish = async () => {
    if (busy) return;
    const shareable = (await toShareablePhoto(photo)) || (photo || '');
    const checked = validateProfileFields({
      firstName,
      lastName,
      location,
      profession,
      company,
      pronouns,
      interests,
      photo: shareable || undefined,
      dateOfBirth: composeDobIso(dob),
    });
    if (!checked.ok) {
      showToast(checked.error);
      return;
    }
    setBusy(true);
    try {
      const nextAccount = {
        ...account,
        phone: phone.trim(),
        contactChannel: 'mycircle' as const,
        contactHandle: '',
      };
      updateAccount(nextAccount);
      const ok = await updateProfile({
        name: checked.name,
        photo: checked.photo || shareable || photo,
        location: checked.location,
        profession: checked.profession,
        company: checked.company,
        pronouns: checked.pronouns,
        interests: checked.interests,
        dateOfBirth: checked.dateOfBirth,
        languages: languages
          .split(/[,/|]/)
          .map((s) => s.trim())
          .filter(Boolean),
        openTo: formatOpenTo(openChips, { openFloor }),
        orbitInitials: nameNeedsInitials(checked.firstName)
          ? (orbitInitials || derivedInitials(checked.firstName, checked.lastName)).slice(
              0,
              LIMITS.initials
            )
          : '',
        contactChannel: 'mycircle',
        contactHandle: '',
      });
      if (!ok) {
        showToast('Could not save profile — try again');
        return;
      }
      await completeProfileSetup(nextAccount);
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
      </View>

      <Text style={styles.title}>Make this you</Text>
      <Text style={styles.subtitle}>
        Name, date of birth, location, and profession are required so people can recognize you.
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
          onPress={async () => {
            const uri = await pickProfilePhoto();
            if (!uri) return;
            setPhoto(uri);
            showToast('Photo selected');
          }}
        >
          <Ionicons name="camera-outline" size={16} color={Colors.accent} />
          <Text style={styles.secondaryBtnTxt}>Photo</Text>
        </Pressable>
      </View>

      <View style={styles.row2}>
        <View style={{ flex: 1 }}>
          <Field
            label="First name"
            value={firstName}
            onChangeText={(t) => {
              setFirstName(t);
              if (!profile.orbitInitials) setOrbitInitials(derivedInitials(t, lastName));
            }}
            placeholder="Required"
            required
            maxLength={LIMITS.firstName}
            autoComplete="given-name"
            textContentType="givenName"
            autoCapitalize="words"
          />
        </View>
        <View style={{ flex: 1 }}>
          <Field
            label="Last name"
            value={lastName}
            onChangeText={(t) => {
              setLastName(t);
              if (!profile.orbitInitials) setOrbitInitials(derivedInitials(firstName, t));
            }}
            placeholder="Required"
            required
            maxLength={LIMITS.lastName}
            autoComplete="family-name"
            textContentType="familyName"
            autoCapitalize="words"
          />
        </View>
      </View>
      {nameNeedsInitials(firstName) ? (
        <Field
          label="Orbit initials"
          value={orbitInitials}
          onChangeText={(t) => setOrbitInitials(t.replace(/[^a-zA-Z]/g, '').toUpperCase())}
          placeholder={derivedInitials(firstName, lastName) || 'SK'}
          maxLength={LIMITS.initials}
          autoCapitalize="characters"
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
          style={[styles.input, styles.dobInput]}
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
          style={[styles.input, styles.dobInput]}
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
          style={[styles.input, styles.dobYear]}
          accessibilityLabel="Birth year"
        />
      </View>
      <Text style={styles.dobHint}>Private · you must be 18+</Text>

      <Field
        label="Pronouns (optional)"
        value={pronouns}
        onChangeText={setPronouns}
        placeholder="e.g. she/her"
        maxLength={LIMITS.pronouns}
        autoCapitalize="none"
      />

      <Field
        label="Profession"
        value={profession}
        onChangeText={setProfession}
        placeholder="e.g. Product designer"
        required
        maxLength={LIMITS.profession}
        autoComplete="organization-title"
        textContentType="jobTitle"
        autoCapitalize="words"
      />
      <Field
        label="Company (optional)"
        value={company}
        onChangeText={setCompany}
        placeholder="e.g. Stripe"
        maxLength={LIMITS.company}
        autoComplete="organization"
        textContentType="organizationName"
        autoCapitalize="words"
      />
      <LocationPicker value={location} onChange={setLocation} label="Location *" />
      <Field
        label="Phone"
        value={phone}
        onChangeText={(t) => setPhone(formatPhoneMask(t))}
        placeholder="(555) 000-0000"
        keyboardType="phone-pad"
        maxLength={LIMITS.phone}
        autoComplete="tel"
        textContentType="telephoneNumber"
        autoCapitalize="none"
      />
      <Field
        label="Languages"
        value={languages}
        onChangeText={setLanguages}
        placeholder="Languages"
        maxLength={LIMITS.languages}
        autoCapitalize="words"
      />
      <Field
        label="Interests (optional)"
        value={interests}
        onChangeText={setInterests}
        placeholder="Design, hiking, …"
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
        title={busy ? 'Saving…' : 'Continue'}
        onPress={() => void finish()}
        disabled={busy}
        style={{ marginTop: 8 }}
      />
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
  maxLength,
  autoComplete,
  textContentType,
  autoCapitalize,
}: {
  label: string;
  value: string;
  onChangeText: (t: string) => void;
  placeholder?: string;
  keyboardType?: 'default' | 'phone-pad';
  required?: boolean;
  maxLength?: number;
  autoComplete?: React.ComponentProps<typeof TextInput>['autoComplete'];
  textContentType?: React.ComponentProps<typeof TextInput>['textContentType'];
  autoCapitalize?: React.ComponentProps<typeof TextInput>['autoCapitalize'];
}) {
  return (
    <View style={styles.field}>
      <Text style={styles.label}>
        {label}
        {required ? ' *' : ''}
      </Text>
      <TextInput
        value={value}
        onChangeText={(t) => onChangeText(maxLength ? t.slice(0, maxLength) : t)}
        placeholder={placeholder}
        placeholderTextColor={Colors.textMuted}
        style={styles.input}
        keyboardType={keyboardType}
        autoCapitalize={autoCapitalize ?? 'sentences'}
        maxLength={maxLength}
        autoComplete={autoComplete}
        textContentType={textContentType}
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
    borderColor: 'rgba(214,180,119,0.4)',
    backgroundColor: Colors.bgElevated,
  },
  secondaryBtnTxt: { color: Colors.accent, fontSize: 13, fontWeight: '600' },
  field: { marginBottom: 12 },
  label: {
    color: Colors.textMuted,
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1.2,
    textTransform: 'uppercase',
    marginBottom: 6,
  },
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
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 10 },
  hint: {
    color: Colors.textMuted,
    fontSize: 12,
    lineHeight: 16,
    marginTop: 8,
    marginBottom: 16,
  },
  dobRow: { flexDirection: 'row', gap: 8, marginBottom: 4 },
  dobInput: { flex: 1, textAlign: 'center' },
  dobYear: { flex: 1.4, textAlign: 'center' },
  dobHint: {
    color: Colors.textMuted,
    fontSize: 11,
    marginBottom: 12,
  },
});
