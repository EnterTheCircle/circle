import React, { useMemo, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { KeyboardScreen } from '@/components/KeyboardScreen';
import { LocationPicker } from '@/components/LocationPicker';
import { Avatar, Chip, Input, PrimaryButton } from '@/components/ui';
import { Colors, Spacing } from '@/constants/theme';
import { useApp } from '@/context/AppContext';
import { initialsFromName } from '@/constants/mockData';
import { api, apiEnabled } from '@/lib/api';
import { getApiToken } from '@/lib/circleAuth';
import { formatOpenTo, OPEN_TO_CHIPS, parseOpenTo } from '@/lib/openTo';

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

function splitName(full: string) {
  const parts = full.trim().split(/\s+/).filter(Boolean);
  return { first: parts[0] || '', last: parts.slice(1).join(' ') || '' };
}

export default function EditProfile() {
  const { profile, updateProfile, showToast } = useApp();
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
  const [bio, setBio] = useState(profile.bio);
  const [interests, setInterests] = useState(profile.interests.join(', '));
  const [photo, setPhoto] = useState(profile.photo);
  const [openChips, setOpenChips] = useState<string[]>(() => parseOpenTo(profile.openTo));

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
          onPress={() =>
            pickPhotoFile((uri) => {
              setPhoto(uri);
              showToast('Photo selected');
            })
          }
        >
          <Text style={styles.photoLink}>Photo</Text>
        </Pressable>
      </View>

      <Field label="First name" value={firstName} onChangeText={setFirstName} />
      <Field label="Last name" value={lastName} onChangeText={setLastName} />
      <LocationPicker value={location} onChange={setLocation} />
      <Field
        label="Profession (optional)"
        value={profession}
        onChangeText={setProfession}
        placeholder="e.g. Product designer"
      />
      <Field
        label="Company (optional)"
        value={company}
        onChangeText={setCompany}
        placeholder="e.g. Stripe"
      />
      <Field
        label="Pronouns (optional)"
        value={pronouns}
        onChangeText={setPronouns}
        placeholder="e.g. she/her"
      />
      <Field label="Bio" value={bio} onChangeText={setBio} />
      <Field label="Interests" value={interests} onChangeText={setInterests} />
      <Text style={styles.label}>Open to on Circle</Text>
      <Text style={styles.hint}>Notes that don’t fit this are asked to be rewritten — they never arrive.</Text>
      <View style={styles.chips}>
        {OPEN_TO_CHIPS.map((c) => {
          const on = openChips.includes(c);
          return (
            <Chip
              key={c}
              label={c}
              active={on}
              onPress={() =>
                setOpenChips((prev) => (prev.includes(c) ? prev.filter((x) => x !== c) : [...prev, c]))
              }
            />
          );
        })}
      </View>

      <PrimaryButton
        title="Save"
        onPress={() => {
          const openTo = formatOpenTo(openChips);
          updateProfile({
            name: name || profile.name,
            location,
            profession: profession.trim(),
            company: company.trim(),
            pronouns: pronouns.trim(),
            bio,
            photo,
            interests: interests
              .split(',')
              .map((s) => s.trim())
              .filter(Boolean),
            openTo,
          });
          if (apiEnabled) {
            void (async () => {
              const token = (await getApiToken()) || undefined;
              if (!token) return;
              await api.updateProfile(token, {
                name: name || profile.name,
                location,
                profession: profession.trim(),
                company: company.trim(),
                pronouns: pronouns.trim(),
                bio,
                photo,
                interests: interests
                  .split(',')
                  .map((s) => s.trim())
                  .filter(Boolean),
                openTo,
              });
            })();
          }
          showToast('Saved');
          router.back();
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
}: {
  label: string;
  value: string;
  onChangeText: (t: string) => void;
  placeholder?: string;
}) {
  return (
    <View style={{ marginBottom: 12 }}>
      <Text style={styles.label}>{label}</Text>
      <Input value={value} onChangeText={onChangeText} placeholder={placeholder} />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.bg },
  photoBlock: { alignItems: 'center', marginBottom: 18, gap: 8 },
  photoLink: { color: Colors.accent, fontWeight: '700', fontSize: 13 },
  hint: { color: Colors.textMuted, fontSize: 13, lineHeight: 18, marginBottom: 10 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 18 },
  label: {
    color: Colors.textMuted,
    fontSize: 11,
    letterSpacing: 1.2,
    fontWeight: '700',
    marginBottom: 8,
  },
});
