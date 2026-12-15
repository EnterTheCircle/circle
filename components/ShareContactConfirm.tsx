import React from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { BlurView } from 'expo-blur';
import { Ionicons } from '@expo/vector-icons';
import { Colors, Fonts, Radii } from '@/constants/theme';
import { channelLabel, type ContactChannel } from '@/constants/mockData';
import { openToLabel, parseOpenTo } from '@/lib/openTo';

type Props = {
  visible: boolean;
  /** Person who will be able to reach out after you share. */
  personName: string;
  /** Your Open to topics (raw profile string). */
  openTo?: string;
  /** Your preferred contact channel. */
  contactChannel?: ContactChannel | string;
  contactHandle?: string;
  busy?: boolean;
  onBack: () => void;
  onConfirm: () => void;
};

/** Confirm before Share — clear, premium, few words. */
export function ShareContactConfirm({
  visible,
  personName,
  openTo,
  contactChannel,
  contactHandle,
  busy,
  onBack,
  onConfirm,
}: Props) {
  const who = (personName || 'Them').trim().split(/\s+/)[0] || 'Them';
  const topics = parseOpenTo(openTo)
    .map((id) => openToLabel(id))
    .join(' · ');
  const method = channelLabel((contactChannel as ContactChannel) || 'mycircle');
  const handle = (contactHandle || '').trim();
  const via =
    method === 'Circle'
      ? 'Circle Notes'
      : handle
        ? `${method} (${handle})`
        : method;

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onBack}>
      <View style={styles.layer}>
        <Pressable style={styles.dim} onPress={onBack} accessibilityLabel="Close" />
        <View style={styles.card}>
          <BlurView intensity={36} tint="dark" style={StyleSheet.absoluteFill} />
          <View style={styles.inner}>
            <View style={styles.iconWrap}>
              <Ionicons name="shield-checkmark-outline" size={22} color={Colors.accent} />
            </View>
            <Text style={styles.title}>Share with {who}?</Text>
            <Text style={styles.body}>
              Sharing lets {who} reach out to you about your approved topics
              {topics ? ` — ${topics}` : ''} — via {via}.
            </Text>
            <Text style={styles.hint}>Only if you accept. You can close notes anytime.</Text>

            <View style={styles.actions}>
              <Pressable
                onPress={onBack}
                disabled={busy}
                style={({ pressed }) => [styles.backBtn, pressed && { opacity: 0.75 }]}
                accessibilityRole="button"
              >
                <Text style={styles.backTxt}>Back</Text>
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
                <Text style={styles.shareTxt}>{busy ? 'Sharing…' : 'Share'}</Text>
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
    ...StyleSheet.absoluteFillObject,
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
    marginBottom: 14,
  },
  title: {
    color: Colors.text,
    fontFamily: Fonts.serifBold,
    fontSize: 22,
    letterSpacing: -0.3,
  },
  body: {
    color: Colors.textSecondary,
    fontSize: 14,
    lineHeight: 21,
    marginTop: 10,
  },
  hint: {
    color: Colors.textMuted,
    fontSize: 12,
    lineHeight: 17,
    marginTop: 10,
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
