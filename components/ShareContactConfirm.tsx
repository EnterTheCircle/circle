import React, { useState } from 'react';
import {
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { BlurView } from 'expo-blur';
import { Colors, Fonts, Radii } from '@/constants/theme';
import { OPEN_TO_OPTIONS, parseOpenTo } from '@/lib/openTo';
import { INTRO_NOTE_MAX, validateIntroNote } from '@/lib/introNote';

type Props = {
  visible: boolean;
  /** Person who will be able to reach out after you share. */
  personName: string;
  /** Bridge who introduced you — note goes only to them. */
  bridgeName?: string;
  /** Your Open to topics (raw profile string). */
  openTo?: string;
  busy?: boolean;
  onBack: () => void;
  onConfirm: (note?: string) => void;
};

/**
 * Confirm before opening an intro channel.
 * Keep copy short — optional note to the bridge, then open.
 */
export function ShareContactConfirm({
  visible,
  personName,
  bridgeName,
  openTo,
  busy,
  onBack,
  onConfirm,
}: Props) {
  const who = (personName || 'Them').trim().split(/\s+/)[0] || 'Them';
  const bridge = (bridgeName || 'your bridge').trim().split(/\s+/)[0] || 'your bridge';
  const topics = parseOpenTo(openTo)
    .map((id) => OPEN_TO_OPTIONS.find((o) => o.id === id)?.short || id)
    .filter(Boolean);
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [wasVisible, setWasVisible] = useState(visible);

  if (visible !== wasVisible) {
    setWasVisible(visible);
    if (visible) {
      setNote('');
      setError('');
    }
  }

  const submit = (raw: string, required?: boolean) => {
    Keyboard.dismiss();
    const checked = validateIntroNote(raw, { required: !!required });
    if (!checked.ok) {
      setError(checked.error);
      return;
    }
    onConfirm(checked.note || undefined);
  };

  const close = () => {
    if (busy) return;
    Keyboard.dismiss();
    onBack();
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={close}>
      <KeyboardAvoidingView
        style={styles.layer}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        keyboardVerticalOffset={Platform.OS === 'ios' ? 8 : 0}
      >
        <Pressable style={styles.dim} onPress={busy ? undefined : close} accessibilityLabel="Close" />
        <View style={styles.card}>
          <BlurView intensity={36} tint="dark" style={StyleSheet.absoluteFill} />
          <View style={styles.inner}>
            <Text style={styles.title}>Pulse with {who}?</Text>
            <Text style={styles.body}>Chat in Circle about topics you’re open to.</Text>

            {topics.length ? (
              <View style={styles.topics}>
                {topics.map((t) => (
                  <View key={t} style={styles.topicChip}>
                    <Text style={styles.topicTxt}>{t}</Text>
                  </View>
                ))}
              </View>
            ) : null}

            <TextInput
              value={note}
              onChangeText={(t) => {
                setNote(t.slice(0, INTRO_NOTE_MAX));
                if (error) setError('');
              }}
              placeholder={`Optional note for ${bridge} and ${who}`}
              placeholderTextColor={Colors.textMuted}
              style={styles.noteInput}
              multiline
              maxLength={INTRO_NOTE_MAX}
              editable={!busy}
              blurOnSubmit
              returnKeyType="done"
              onSubmitEditing={() => Keyboard.dismiss()}
            />
            <View style={styles.noteMeta}>
              {error ? <Text style={styles.noteError}>{error}</Text> : <View />}
              <Text style={styles.noteCount}>
                {note.length}/{INTRO_NOTE_MAX}
              </Text>
            </View>

            <Pressable
              onPress={() => submit(note.trim() ? note : '')}
              disabled={busy}
              style={({ pressed }) => [
                styles.primary,
                pressed && { opacity: 0.88 },
                busy && { opacity: 0.55 },
              ]}
              accessibilityRole="button"
            >
              <Text style={styles.primaryTxt}>
                {busy ? 'Opening…' : note.trim() ? 'Open with note' : 'Open Pulse'}
              </Text>
            </Pressable>

            {note.trim() ? (
              <Pressable
                onPress={() => submit('')}
                disabled={busy}
                style={styles.skip}
                accessibilityRole="button"
              >
                <Text style={styles.skipTxt}>Open without a note</Text>
              </Pressable>
            ) : (
              <Pressable onPress={close} disabled={busy} style={styles.skip} accessibilityRole="button">
                <Text style={styles.skipTxt}>Not now</Text>
              </Pressable>
            )}

            {note.trim() ? (
              <Pressable onPress={close} disabled={busy} style={styles.skipQuiet} accessibilityRole="button">
                <Text style={styles.skipQuietTxt}>Not now</Text>
              </Pressable>
            ) : null}
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  layer: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  dim: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(0,0,0,0.55)',
  },
  card: {
    marginHorizontal: 12,
    marginBottom: Platform.OS === 'ios' ? 28 : 16,
    borderRadius: Radii.lg,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(214,180,119,0.28)',
    backgroundColor: Colors.bgCard,
  },
  inner: {
    padding: 20,
    gap: 10,
  },
  title: {
    color: Colors.text,
    fontSize: 22,
    fontFamily: Fonts.sansSemi,
    letterSpacing: -0.3,
  },
  body: {
    color: Colors.textSecondary,
    fontSize: 14,
    lineHeight: 20,
    fontFamily: Fonts.sans,
  },
  topics: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 2,
  },
  topicChip: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: Radii.full,
    backgroundColor: Colors.accentSoft,
    borderWidth: 1,
    borderColor: 'rgba(214,180,119,0.28)',
  },
  topicTxt: {
    color: Colors.textSecondary,
    fontSize: 12,
    fontFamily: Fonts.sansMedium,
  },
  noteInput: {
    minHeight: 52,
    maxHeight: 88,
    borderWidth: 1,
    borderColor: Colors.borderStrong,
    backgroundColor: Colors.bgElevated,
    borderRadius: Radii.md,
    paddingHorizontal: 12,
    paddingVertical: 10,
    color: Colors.text,
    fontSize: 14,
    fontFamily: Fonts.sans,
    textAlignVertical: 'top',
    marginTop: 4,
  },
  noteMeta: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: -4,
  },
  noteError: { color: Colors.danger, fontSize: 12, flex: 1, paddingRight: 8 },
  noteCount: { color: Colors.textMuted, fontSize: 11, fontFamily: Fonts.sansMedium },
  primary: {
    backgroundColor: Colors.accent,
    borderRadius: Radii.full,
    paddingVertical: 13,
    alignItems: 'center',
    marginTop: 6,
  },
  primaryTxt: {
    color: Colors.bg,
    fontFamily: Fonts.sansBold,
    fontSize: 15,
  },
  skip: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 12,
    borderRadius: Radii.full,
    borderWidth: 1.5,
    borderColor: Colors.accent,
  },
  skipTxt: {
    color: Colors.accent,
    fontSize: 14,
    fontFamily: Fonts.sansSemi,
  },
  skipQuiet: {
    alignItems: 'center',
    paddingBottom: 4,
  },
  skipQuietTxt: {
    color: Colors.textMuted,
    fontSize: 13,
    fontFamily: Fonts.sansMedium,
  },
});
