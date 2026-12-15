import React, { useMemo, useState } from 'react';
import { Linking, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Colors, Radii } from '@/constants/theme';
import { linkedInProfileUrl, normalizeLinkedInHandle } from '@/lib/linkedinHandle';

type Props = {
  /** When true, expand the manual entry UI (e.g. after lookup with no good match). */
  initiallyOpen?: boolean;
  onConfirm: (handle: string, url: string) => void;
};

/**
 * Fallback when auto LinkedIn match misses — enter vanity username,
 * see constructed URL, confirm into the same “is this you” save path.
 */
export function LinkedInManualFallback({ initiallyOpen = false, onConfirm }: Props) {
  const [open, setOpen] = useState(initiallyOpen);
  const [raw, setRaw] = useState('');
  const handle = useMemo(() => normalizeLinkedInHandle(raw), [raw]);
  const url = useMemo(() => linkedInProfileUrl(handle), [handle]);

  if (!open) {
    return (
      <Pressable onPress={() => setOpen(true)} style={styles.openLink}>
        <Text style={styles.openLinkTxt}>Not in the list? Enter LinkedIn URL or username</Text>
      </Pressable>
    );
  }

  return (
    <View style={styles.box}>
      <Text style={styles.title}>Enter your LinkedIn URL or username</Text>
      <Text style={styles.guide}>
        Paste your full profile link, or just the part after linkedin.com/in/. On the LinkedIn app,
        open your profile → share or “…” → Copy profile URL.
      </Text>
      <Text style={styles.label}>URL or username</Text>
      <TextInput
        value={raw}
        onChangeText={setRaw}
        placeholder="linkedin.com/in/you or your-username"
        placeholderTextColor={Colors.textMuted}
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="username"
        textContentType="username"
        maxLength={80}
        style={styles.input}
      />
      {url ? (
        <View style={styles.urlRow}>
          <Text style={styles.urlLabel}>Your profile link</Text>
          <Pressable onPress={() => void Linking.openURL(url)}>
            <Text style={styles.url}>{url}</Text>
          </Pressable>
          <Text style={styles.verifyHint}>Open the link to verify it’s you online.</Text>
        </View>
      ) : (
        <Text style={styles.verifyHint}>Example: linkedin.com/in/satyanadella → satyanadella</Text>
      )}
      <Pressable
        style={[styles.confirm, !handle && styles.confirmDisabled]}
        disabled={!handle}
        onPress={() => onConfirm(handle, url)}
      >
        <Text style={styles.confirmTxt}>This is me</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  openLink: { paddingVertical: 8 },
  openLinkTxt: {
    color: Colors.accent,
    fontSize: 13,
    fontWeight: '600',
    textAlign: 'center',
  },
  box: {
    borderRadius: Radii.xl,
    borderWidth: 1,
    borderColor: Colors.borderStrong,
    backgroundColor: Colors.bgCard,
    padding: 14,
    gap: 8,
  },
  title: { color: Colors.text, fontSize: 15, fontWeight: '700' },
  guide: { color: Colors.textSecondary, fontSize: 12, lineHeight: 17 },
  label: {
    color: Colors.textMuted,
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1,
    textTransform: 'uppercase',
    marginTop: 4,
  },
  input: {
    borderWidth: 1,
    borderColor: Colors.borderStrong,
    backgroundColor: Colors.bgElevated,
    borderRadius: Radii.lg,
    paddingHorizontal: 14,
    paddingVertical: 11,
    color: Colors.text,
    fontSize: 15,
  },
  urlRow: { gap: 4, marginTop: 2 },
  urlLabel: { color: Colors.textMuted, fontSize: 11, fontWeight: '600' },
  url: { color: Colors.accent, fontSize: 13, fontWeight: '600' },
  verifyHint: { color: Colors.textMuted, fontSize: 11, lineHeight: 15 },
  confirm: {
    marginTop: 6,
    paddingVertical: 11,
    borderRadius: Radii.lg,
    alignItems: 'center',
    backgroundColor: Colors.accentSoft,
    borderWidth: 1,
    borderColor: 'rgba(214,180,119,0.5)',
  },
  confirmDisabled: { opacity: 0.4 },
  confirmTxt: { color: Colors.accent, fontWeight: '700', fontSize: 13 },
});
