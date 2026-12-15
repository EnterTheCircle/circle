import React, { useEffect, useState } from 'react';
import {
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { BlurView } from 'expo-blur';
import { Ionicons } from '@expo/vector-icons';
import { Colors, Fonts, Radii } from '@/constants/theme';
import { openToLabel, parseOpenTo } from '@/lib/openTo';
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
 * Always Circle Pulse — never hand off phone / iMessage here.
 * Optional short note goes only to the bridge.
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
  const topics = parseOpenTo(openTo).map((id) => openToLabel(id));
  const [note, setNote] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (visible) {
      setNote('');
      setError('');
    }
  }, [visible]);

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
          <ScrollView
            keyboardShouldPersistTaps="handled"
            bounces={false}
            contentContainerStyle={styles.inner}
          >
            <View style={styles.iconWrap}>
              <Ionicons name="chatbubble-ellipses-outline" size={22} color={Colors.accent} />
            </View>

            <Text style={styles.eyebrow}>Circle Pulse</Text>
            <Text style={styles.title}>Open a Pulse with {who}?</Text>
            <Text style={styles.body}>
              Warm intro — no cold email, no cold pitches. {who} can reach you here only on topics
              you’re open to.
            </Text>

            {topics.length ? (
              <View style={styles.topics}>
                {topics.map((t) => (
                  <View key={t} style={styles.topicChip}>
                    <Text style={styles.topicTxt}>{t}</Text>
                  </View>
                ))}
              </View>
            ) : null}

            <Text style={styles.noteLabel}>Optional note to {bridge}</Text>
            <TextInput
              value={note}
              onChangeText={(t) => {
                setNote(t.slice(0, INTRO_NOTE_MAX));
                if (error) setError('');
              }}
              placeholder="e.g. Happy to connect — thanks for the intro"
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

            <Text style={styles.hint}>You can close the chat anytime.</Text>

            <Pressable
              onPress={() => submit(note, true)}
              disabled={busy || !note.trim()}
              style={({ pressed }) => [
                styles.primary,
                pressed && { opacity: 0.88 },
                (busy || !note.trim()) && { opacity: 0.55 },
              ]}
              accessibilityRole="button"
            >
              <Text style={styles.primaryTxt}>{busy ? 'Opening…' : 'Open with note'}</Text>
            </Pressable>

            <Pressable
              onPress={() => submit('')}
              disabled={busy}
              style={({ pressed }) => [styles.secondary, pressed && { opacity: 0.85 }]}
              accessibilityRole="button"
            >
              <Text style={styles.secondaryTxt}>Open without a note</Text>
            </Pressable>

            <Pressable onPress={close} disabled={busy} style={styles.skip} accessibilityRole="button">
              <Text style={styles.skipTxt}>Not now</Text>
            </Pressable>
          </ScrollView>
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
    maxHeight: '88%',
  },
  inner: {
    padding: 20,
    gap: 10,
  },
  iconWrap: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Colors.accentSoft,
    borderWidth: 1,
    borderColor: 'rgba(214,180,119,0.35)',
  },
  eyebrow: {
    color: Colors.accent,
    fontSize: 11,
    fontFamily: Fonts.sansSemi,
    letterSpacing: 1,
    textTransform: 'uppercase',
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
  noteLabel: {
    color: Colors.textMuted,
    fontSize: 11,
    fontFamily: Fonts.sansSemi,
    letterSpacing: 0.4,
    textTransform: 'uppercase',
    marginTop: 4,
  },
  noteInput: {
    minHeight: 56,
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
  },
  noteMeta: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: -4,
  },
  noteError: { color: Colors.danger, fontSize: 12, flex: 1, paddingRight: 8 },
  noteCount: { color: Colors.textMuted, fontSize: 11, fontFamily: Fonts.sansMedium },
  hint: {
    color: Colors.textMuted,
    fontSize: 12,
    fontFamily: Fonts.sans,
  },
  primary: {
    backgroundColor: Colors.accent,
    borderRadius: Radii.full,
    paddingVertical: 13,
    alignItems: 'center',
    marginTop: 4,
  },
  primaryTxt: {
    color: Colors.bg,
    fontFamily: Fonts.sansBold,
    fontSize: 15,
  },
  secondary: {
    borderRadius: Radii.full,
    borderWidth: 1,
    borderColor: Colors.borderStrong,
    paddingVertical: 12,
    alignItems: 'center',
  },
  secondaryTxt: {
    color: Colors.text,
    fontFamily: Fonts.sansSemi,
    fontSize: 14,
  },
  skip: {
    alignItems: 'center',
    paddingVertical: 10,
  },
  skipTxt: {
    color: Colors.textMuted,
    fontSize: 13,
    fontFamily: Fonts.sansMedium,
  },
});
