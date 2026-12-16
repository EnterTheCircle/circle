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
import { INTRO_NOTE_MAX, validateIntroNote } from '@/lib/introNote';

type Props = {
  visible: boolean;
  title: string;
  body: string;
  placeholder: string;
  confirmLabel?: string;
  skipLabel?: string;
  /** When true, primary action requires a non-empty note. */
  requireNote?: boolean;
  busy?: boolean;
  onClose: () => void;
  /** Approve / continue with optional note. */
  onConfirm: (note: string) => void;
  /** Optional secondary: continue with no note. */
  onSkip?: () => void;
};

/**
 * Short optional note for intro approve / open-Pulse thanks.
 */
export function IntroNoteSheet({
  visible,
  title,
  body,
  placeholder,
  confirmLabel = 'Send',
  skipLabel = 'Continue without a note',
  requireNote,
  busy,
  onClose,
  onConfirm,
  onSkip,
}: Props) {
  const [draft, setDraft] = useState('');
  const [error, setError] = useState('');
  const [wasVisible, setWasVisible] = useState(visible);

  if (visible !== wasVisible) {
    setWasVisible(visible);
    if (visible) {
      setDraft('');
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
    onConfirm(checked.note);
  };

  const close = () => {
    if (busy) return;
    Keyboard.dismiss();
    onClose();
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={close}>
      <KeyboardAvoidingView
        style={styles.layer}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        keyboardVerticalOffset={Platform.OS === 'ios' ? 8 : 0}
      >
        <Pressable style={styles.dim} onPress={busy ? undefined : close} />
        <View style={styles.card}>
          <BlurView intensity={36} tint="dark" style={StyleSheet.absoluteFill} />
          <View style={styles.inner}>
            <Text style={styles.eyebrow}>Short note</Text>
            <Text style={styles.title}>{title}</Text>
            <Text style={styles.body}>{body}</Text>

            <TextInput
              value={draft}
              onChangeText={(t) => {
                const next = t.slice(0, INTRO_NOTE_MAX);
                setDraft(next);
                if (error) setError('');
              }}
              placeholder={placeholder}
              placeholderTextColor={Colors.textMuted}
              style={styles.input}
              multiline
              maxLength={INTRO_NOTE_MAX}
              editable={!busy}
              autoFocus={Platform.OS !== 'web'}
              blurOnSubmit
              returnKeyType="done"
              onSubmitEditing={() => Keyboard.dismiss()}
            />
            <View style={styles.metaRow}>
              {error ? <Text style={styles.error}>{error}</Text> : <View />}
              <Text style={styles.count}>
                {draft.length}/{INTRO_NOTE_MAX}
              </Text>
            </View>

            <Pressable
              onPress={() => submit(draft, requireNote)}
              disabled={busy || (requireNote && !draft.trim())}
              style={({ pressed }) => [
                styles.primary,
                pressed && { opacity: 0.88 },
                (busy || (requireNote && !draft.trim())) && { opacity: 0.55 },
              ]}
              accessibilityRole="button"
            >
              <Text style={styles.primaryTxt}>{busy ? 'Sending…' : confirmLabel}</Text>
            </Pressable>

            {onSkip ? (
              <Pressable
                onPress={() => {
                  Keyboard.dismiss();
                  onSkip();
                }}
                disabled={busy}
                style={styles.skip}
                accessibilityRole="button"
              >
                <Text style={styles.skipTxt}>{skipLabel}</Text>
              </Pressable>
            ) : (
              <Pressable onPress={close} disabled={busy} style={styles.skip}>
                <Text style={styles.skipTxt}>Cancel</Text>
              </Pressable>
            )}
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
    padding: 18,
    gap: 10,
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
    fontSize: 20,
    fontFamily: Fonts.sansSemi,
    letterSpacing: -0.3,
  },
  body: {
    color: Colors.textSecondary,
    fontSize: 14,
    lineHeight: 20,
    fontFamily: Fonts.sans,
  },
  input: {
    minHeight: 72,
    maxHeight: 110,
    borderWidth: 1,
    borderColor: Colors.borderStrong,
    backgroundColor: Colors.bgElevated,
    borderRadius: Radii.md,
    paddingHorizontal: 12,
    paddingVertical: 10,
    color: Colors.text,
    fontSize: 15,
    fontFamily: Fonts.sans,
    textAlignVertical: 'top',
  },
  metaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: -4,
  },
  error: {
    color: Colors.danger,
    fontSize: 12,
    flex: 1,
    paddingRight: 8,
  },
  count: {
    color: Colors.textMuted,
    fontSize: 11,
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
});
