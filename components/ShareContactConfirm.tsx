import React from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { BlurView } from 'expo-blur';
import { Ionicons } from '@expo/vector-icons';
import { Colors, Fonts, Radii } from '@/constants/theme';
import { openToLabel, parseOpenTo } from '@/lib/openTo';

type Props = {
  visible: boolean;
  /** Person who will be able to reach out after you share. */
  personName: string;
  /** Your Open to topics (raw profile string). */
  openTo?: string;
  busy?: boolean;
  onBack: () => void;
  onConfirm: () => void;
};

/**
 * Confirm before opening an intro channel.
 * Always Circle Pulse — never hand off phone / iMessage here.
 */
export function ShareContactConfirm({
  visible,
  personName,
  openTo,
  busy,
  onBack,
  onConfirm,
}: Props) {
  const who = (personName || 'Them').trim().split(/\s+/)[0] || 'Them';
  const topics = parseOpenTo(openTo).map((id) => openToLabel(id));

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onBack}>
      <View style={styles.layer}>
        <Pressable style={styles.dim} onPress={onBack} accessibilityLabel="Close" />
        <View style={styles.card}>
          <BlurView intensity={36} tint="dark" style={StyleSheet.absoluteFill} />
          <View style={styles.inner}>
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

            <Text style={styles.hint}>You can close the chat anytime.</Text>

            <View style={styles.actions}>
              <Pressable
                onPress={onBack}
                disabled={busy}
                style={({ pressed }) => [styles.backBtn, pressed && { opacity: 0.75 }]}
                accessibilityRole="button"
              >
                <Text style={styles.backTxt}>Not now</Text>
              </Pressable>
              <Pressable
                onPress={onConfirm}
                disabled={busy}
                style={({ pressed }) => [
                  styles.shareBtn,
                  pressed && { opacity: 0.88 },
                  busy && { opacity: 0.6 },
                ]}
                accessibilityRole="button"
              >
                <Text style={styles.shareTxt}>{busy ? 'Opening…' : 'Open Pulse'}</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  layer: {
    flex: 1,
    justifyContent: 'flex-end',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingBottom: 28,
  },
  dim: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(5,5,5,0.62)',
  },
  card: {
    width: '100%',
    maxWidth: 420,
    borderRadius: 24,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(214,180,119,0.28)',
    backgroundColor: 'rgba(16,14,12,0.94)',
    zIndex: 2,
  },
  inner: {
    paddingHorizontal: 20,
    paddingTop: 22,
    paddingBottom: 18,
  },
  iconWrap: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Colors.accentSoft,
    marginBottom: 12,
  },
  eyebrow: {
    color: Colors.accent,
    fontFamily: Fonts.sansSemi,
    fontSize: 12,
    letterSpacing: 0.6,
    textTransform: 'uppercase',
    marginBottom: 6,
  },
  title: {
    color: Colors.text,
    fontFamily: Fonts.serifBold,
    fontSize: 22,
    letterSpacing: -0.3,
  },
  body: {
    color: Colors.textSecondary,
    fontSize: 15,
    lineHeight: 22,
    marginTop: 10,
  },
  topics: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 14,
  },
  topicChip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: Radii.full,
    borderWidth: 1,
    borderColor: 'rgba(214,180,119,0.28)',
    backgroundColor: 'rgba(214,180,119,0.08)',
  },
  topicTxt: {
    color: Colors.textSecondary,
    fontFamily: Fonts.sansMedium,
    fontSize: 12,
  },
  hint: {
    color: Colors.textMuted,
    fontSize: 12,
    lineHeight: 17,
    marginTop: 12,
  },
  actions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 20,
  },
  backBtn: {
    paddingVertical: 14,
    paddingHorizontal: 18,
    borderRadius: Radii.full,
    borderWidth: 1,
    borderColor: 'rgba(244,240,232,0.14)',
  },
  backTxt: {
    color: Colors.textSecondary,
    fontFamily: Fonts.sansSemi,
    fontSize: 14,
  },
  shareBtn: {
    flex: 1,
    backgroundColor: Colors.accent,
    borderRadius: Radii.full,
    paddingVertical: 14,
    alignItems: 'center',
  },
  shareTxt: {
    color: Colors.bg,
    fontFamily: Fonts.sansBold,
    fontSize: 15,
  },
});
