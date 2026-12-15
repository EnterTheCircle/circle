import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Chip, Input } from '@/components/ui';
import { CircleMark } from '@/components/Logo';
import { ContactChannel, channelLabel } from '@/constants/mockData';
import { Colors, Fonts, Radii, Spacing } from '@/constants/theme';
import { LIMITS } from '@/lib/inputLimits';

const OTHER: ContactChannel[] = ['whatsapp', 'imessage', 'linkedin', 'email', 'discord'];

const NOTE_RULES: { ok: boolean; text: string }[] = [
  { ok: true, text: 'No more than two from the same side' },
  { ok: true, text: 'Always within topics you select' },
  { ok: false, text: 'No cold messaging' },
];

function handlePlaceholder(channel: ContactChannel) {
  switch (channel) {
    case 'linkedin':
      return 'linkedin.com/in/you';
    case 'email':
      return 'you@email.com';
    default:
      return '+1 555 123 4567';
  }
}

function handleLabel(channel: ContactChannel) {
  switch (channel) {
    case 'linkedin':
      return 'LinkedIn';
    case 'whatsapp':
      return 'WhatsApp number';
    case 'imessage':
      return 'iMessage number';
    case 'email':
      return 'Email';
    default:
      return 'Handle';
  }
}

export function ContactPreference({
  channel,
  handle,
  onChannel,
  onHandle,
}: {
  channel: ContactChannel;
  handle: string;
  onChannel: (ch: ContactChannel) => void;
  onHandle: (v: string) => void;
}) {
  const circleOn = channel === 'mycircle';
  const [ownOpen, setOwnOpen] = useState(!circleOn);

  return (
    <View style={styles.wrap}>
      <Text style={styles.label}>How people reach you</Text>

      <Pressable
        onPress={() => {
          onChannel('mycircle');
          setOwnOpen(false);
        }}
        style={[styles.circleCard, circleOn && styles.circleCardOn]}
      >
        <View style={styles.mark} pointerEvents="none">
          <CircleMark size={34} />
        </View>
        <View style={styles.circleHead}>
          <Text style={styles.circleTitle}>Circle Notes</Text>
          {circleOn ? <Text style={styles.defaultTag}>Default</Text> : null}
        </View>
        {NOTE_RULES.map((r, i) => (
          <View key={r.text} style={[styles.rule, i === NOTE_RULES.length - 1 && styles.ruleLast]}>
            <View style={[styles.ruleIcon, r.ok ? styles.ruleOk : styles.ruleNo]}>
              <Ionicons
                name={r.ok ? 'checkmark' : 'close'}
                size={12}
                color={r.ok ? Colors.accent : '#F87171'}
              />
            </View>
            <Text style={[styles.ruleTxt, !r.ok && styles.ruleTxtNo]}>{r.text}</Text>
          </View>
        ))}
      </Pressable>

      <Pressable
        onPress={() => setOwnOpen((v) => !v)}
        style={styles.ownHit}
        accessibilityRole="button"
        accessibilityState={{ expanded: ownOpen }}
      >
        <Text style={styles.also}>Use something else</Text>
        <Ionicons
          name={ownOpen ? 'chevron-up' : 'chevron-down'}
          size={16}
          color={Colors.textMuted}
        />
      </Pressable>
      {ownOpen ? (
        <View style={styles.ownBody}>
          <View style={styles.row}>
            {OTHER.map((ch) => (
              <Chip
                key={ch}
                label={channelLabel(ch)}
                active={channel === ch}
                onPress={() => onChannel(ch)}
              />
            ))}
          </View>
          {!circleOn ? (
            <View style={{ marginTop: 10 }}>
              <Text style={styles.label}>{handleLabel(channel)}</Text>
              <Input
                value={handle}
                onChangeText={onHandle}
                placeholder={handlePlaceholder(channel)}
                maxLength={LIMITS.handle}
                autoCapitalize="none"
                autoCorrect={false}
                keyboardType={channel === 'email' ? 'email-address' : 'default'}
                autoComplete={
                  channel === 'email' ? 'email' : channel === 'linkedin' ? 'username' : 'tel'
                }
                textContentType={
                  channel === 'email'
                    ? 'emailAddress'
                    : channel === 'linkedin'
                      ? 'username'
                      : 'telephoneNumber'
                }
              />
            </View>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { marginBottom: 18, alignSelf: 'stretch', width: '100%' },
  label: {
    color: Colors.textMuted,
    fontSize: 11,
    letterSpacing: 1,
    fontWeight: '700',
    textTransform: 'uppercase',
    marginBottom: 8,
  },
  circleCard: {
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.bgCard,
    borderRadius: Radii.lg,
    paddingTop: 14,
    paddingBottom: 16,
    paddingLeft: Spacing.md,
    paddingRight: Spacing.md,
    marginBottom: 14,
  },
  circleCardOn: {
    borderColor: 'rgba(214,180,119,0.55)',
    backgroundColor: 'rgba(214,180,119,0.08)',
  },
  mark: {
    position: 'absolute',
    top: 10,
    right: 12,
    opacity: 0.72,
  },
  circleHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 12,
    paddingRight: 40,
  },
  circleTitle: {
    color: Colors.text,
    fontFamily: Fonts.serifBold,
    fontSize: 20,
    letterSpacing: -0.4,
  },
  defaultTag: {
    color: Colors.accent,
    fontSize: 10,
    fontFamily: Fonts.sansSemi,
    letterSpacing: 0.6,
  },
  rule: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    marginBottom: 10,
  },
  ruleLast: { marginBottom: 0 },
  ruleIcon: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ruleOk: {
    borderColor: 'rgba(214,180,119,0.55)',
    backgroundColor: 'rgba(214,180,119,0.12)',
  },
  ruleNo: {
    borderColor: 'rgba(248,113,113,0.4)',
    backgroundColor: 'rgba(248,113,113,0.1)',
  },
  ruleTxt: {
    color: Colors.textSecondary,
    fontSize: 13,
    lineHeight: 18,
    fontFamily: Fonts.sans,
    flex: 1,
  },
  ruleTxtNo: {
    color: Colors.textMuted,
  },
  ownHit: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 10,
  },
  also: {
    color: Colors.textMuted,
    fontSize: 11,
    letterSpacing: 1.2,
    fontWeight: '700',
    textTransform: 'uppercase',
  },
  ownBody: { marginTop: 2, marginBottom: 4 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
});
