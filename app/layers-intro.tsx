import React, { useState } from 'react';
import { Image, Linking, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { PrimaryButton } from '@/components/ui';
import { Logo } from '@/components/Logo';
import { ADD_COPY } from '@/constants/addCopy';
import type { Person } from '@/constants/mockData';
import { Colors, Fonts, Radii, Spacing, Typography } from '@/constants/theme';
import { useApp } from '@/context/AppContext';
import { avatarSource } from '@/lib/avatars';

/**
 * First ~30s after profile setup: Known vs Circle, then consentful preview of
 * up to five **device contacts** — nothing writes to Known until Confirm.
 */
export default function LayersIntroScreen() {
  const insets = useSafeAreaInsets();
  const { previewFiveContacts, confirmAddKnownPeople, completeLayersIntro, showToast } =
    useApp();
  const [busy, setBusy] = useState(false);
  const [permHint, setPermHint] = useState('');
  const [preview, setPreview] = useState<Person[] | null>(null);

  const goHome = async () => {
    await completeLayersIntro();
    router.replace('/(tabs)');
  };

  const onLoadPreview = async () => {
    if (busy) return;
    setBusy(true);
    setPermHint('');
    try {
      const res = await previewFiveContacts();
      if (!res.ok) {
        setPreview(null);
        setPermHint(res.message);
        if (res.reason === 'permission' && Platform.OS === 'ios') {
          showToast('Open Settings to allow Contacts');
        } else {
          showToast(res.message);
        }
        return;
      }
      setPreview(res.people);
      if (!res.people.length) {
        setPermHint('No new contacts to add.');
      }
    } finally {
      setBusy(false);
    }
  };

  const onConfirm = async () => {
    if (busy || !preview?.length) return;
    setBusy(true);
    try {
      const n = await confirmAddKnownPeople(preview);
      showToast(n > 0 ? `Added ${n} to Known` : 'Those contacts are already Known');
      await goHome();
    } finally {
      setBusy(false);
    }
  };

  const onSkip = async () => {
    if (busy) return;
    setBusy(true);
    try {
      // Skip = no contacts written.
      setPreview(null);
      await goHome();
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={[styles.screen, { paddingTop: insets.top + 12, paddingBottom: insets.bottom + 20 }]}>
      <View style={styles.top}>
        <Logo size={26} />
      </View>

      <Text style={styles.title}>Known, then Circle</Text>
      <Text style={styles.lead}>
        Soft-add by phone first. If you both save each other as Known, Circle lands automatically. No feed —
        just your people.
      </Text>

      <View style={styles.stage}>
        <View style={styles.orbitHint} />
        <View style={styles.nodeWrap}>
          <View style={[styles.node, styles.nodeKnown]}>
            <Text style={styles.nodeLetterMuted}>K</Text>
          </View>
          <Text style={styles.badgeKnown}>{ADD_COPY.knownLayer}</Text>
          <Text style={styles.hint}>{ADD_COPY.softHint}</Text>
        </View>
        <View style={styles.nodeWrap}>
          <View style={[styles.node, styles.nodeCircle]}>
            <Text style={styles.nodeLetter}>C</Text>
          </View>
          <Text style={styles.badgeCircle}>Circle</Text>
          <Text style={styles.hint}>{ADD_COPY.hardHint}</Text>
        </View>
      </View>

      <Text style={styles.section}>Start your map</Text>
      <Text style={styles.sectionBody}>
        We’ll show up to five people from your phone contacts. Nothing is saved until you confirm.
      </Text>

      {permHint ? <Text style={styles.permHint}>{permHint}</Text> : null}

      {preview && preview.length > 0 ? (
        <View style={styles.previewRow}>
          {preview.map((p) => (
            <View key={p.id} style={styles.previewItem}>
              <Image source={avatarSource(p.photo)} style={styles.previewPhoto} />
              <Text style={styles.previewName} numberOfLines={1}>
                {p.firstName || p.name}
              </Text>
            </View>
          ))}
        </View>
      ) : null}

      {preview && preview.length > 0 ? (
        <PrimaryButton
          title={busy ? 'Saving…' : `Confirm · add ${preview.length} to Known`}
          onPress={() => void onConfirm()}
          disabled={busy}
          style={{ marginTop: 12 }}
        />
      ) : (
        <PrimaryButton
          title={busy ? 'Loading…' : 'Choose from contacts'}
          onPress={() => void onLoadPreview()}
          disabled={busy}
          style={{ marginTop: 8 }}
        />
      )}

      {permHint ? (
        <Pressable
          onPress={() => {
            if (Platform.OS === 'ios') void Linking.openSettings();
            else void onLoadPreview();
          }}
          style={styles.settingsLink}
        >
          <Text style={styles.settingsTxt}>
            {Platform.OS === 'ios' ? 'Open Settings' : 'Try contacts again'}
          </Text>
        </Pressable>
      ) : null}

      <Pressable onPress={() => void onSkip()} disabled={busy} style={styles.skip} hitSlop={10}>
        <Text style={styles.skipTxt}>
          {preview?.length ? 'Skip — don’t add these' : 'Continue without'}
        </Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: Colors.bg,
    paddingHorizontal: Spacing.lg,
  },
  top: { marginBottom: 12 },
  title: {
    ...Typography.hero,
    fontSize: 28,
    marginBottom: 8,
  },
  lead: {
    ...Typography.bodySm,
    color: Colors.textSecondary,
    marginBottom: 28,
    maxWidth: 340,
  },
  stage: {
    flexDirection: 'row',
    justifyContent: 'space-evenly',
    alignItems: 'flex-start',
    paddingVertical: 28,
    marginBottom: 28,
    borderRadius: Radii.xl,
    backgroundColor: Colors.bgCard,
    borderWidth: 1,
    borderColor: Colors.borderStrong,
    overflow: 'hidden',
  },
  orbitHint: {
    ...StyleSheet.absoluteFill,
    borderWidth: 1,
    borderColor: 'rgba(245,236,220,0.06)',
    borderRadius: 999,
    margin: 28,
  },
  nodeWrap: { alignItems: 'center', width: 132, gap: 6, zIndex: 1 },
  node: {
    width: 72,
    height: 72,
    borderRadius: 36,
    overflow: 'hidden',
    borderWidth: 2,
    marginBottom: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  nodeKnown: {
    borderColor: '#9CA3AF',
    borderStyle: 'dashed',
    backgroundColor: 'rgba(18, 16, 14, 0.92)',
  },
  nodeCircle: {
    borderColor: '#34D399',
    backgroundColor: Colors.bgElevated,
  },
  nodeLetter: {
    color: Colors.text,
    fontFamily: Fonts.sansSemi,
    fontSize: 22,
  },
  nodeLetterMuted: {
    color: 'rgba(168, 162, 158, 0.85)',
    fontFamily: Fonts.sansMedium,
    fontSize: 22,
  },
  badgeKnown: {
    color: 'rgba(156, 163, 175, 0.95)',
    fontFamily: Fonts.sansSemi,
    fontSize: 10,
    letterSpacing: 0.6,
    textTransform: 'uppercase',
  },
  badgeCircle: {
    color: '#34D399',
    fontFamily: Fonts.sansSemi,
    fontSize: 10,
    letterSpacing: 0.6,
    textTransform: 'uppercase',
  },
  hint: {
    color: Colors.textMuted,
    fontFamily: Fonts.sans,
    fontSize: 11,
    textAlign: 'center',
    lineHeight: 14,
  },
  section: {
    color: Colors.text,
    fontFamily: Fonts.sansSemi,
    fontSize: 16,
    marginBottom: 6,
  },
  sectionBody: {
    ...Typography.bodySm,
    color: Colors.textSecondary,
    marginBottom: 4,
  },
  permHint: {
    ...Typography.bodySm,
    color: Colors.accent,
    marginTop: 10,
    marginBottom: 4,
  },
  previewRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    marginTop: 14,
    justifyContent: 'flex-start',
  },
  previewItem: { width: 56, alignItems: 'center', gap: 4 },
  previewPhoto: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: Colors.bgElevated,
  },
  previewName: {
    color: Colors.textSecondary,
    fontFamily: Fonts.sansMedium,
    fontSize: 10,
    textAlign: 'center',
    width: 56,
  },
  settingsLink: { alignItems: 'center', paddingTop: 12 },
  settingsTxt: { color: Colors.accent, fontFamily: Fonts.sansSemi, fontSize: 14 },
  skip: { alignItems: 'center', paddingVertical: 16 },
  skipTxt: { color: Colors.textMuted, fontFamily: Fonts.sansMedium, fontSize: 14 },
});
