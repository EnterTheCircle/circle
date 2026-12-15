import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { CircleMark } from '@/components/Logo';
import { Colors, Fonts, Radii, Spacing } from '@/constants/theme';

const NOTE_RULES: { ok: boolean; text: string }[] = [
  { ok: true, text: 'Warm intros — no cold email' },
  { ok: true, text: 'No cold sales pitches' },
  { ok: true, text: 'Only on topics you’re open to' },
  { ok: true, text: 'You can share email or LinkedIn in Pulse' },
  { ok: false, text: 'No cold messaging' },
];

/**
 * Reach-out is Circle Pulse only — no WhatsApp / iMessage / email picker.
 */
export function ContactPreference() {
  return (
    <View style={styles.wrap}>
      <Text style={styles.label}>How people reach you</Text>
      <View style={[styles.circleCard, styles.circleCardOn]}>
        <View style={styles.mark} pointerEvents="none">
          <CircleMark size={34} />
        </View>
        <View style={styles.circleHead}>
          <Text style={styles.circleTitle}>Circle Pulse</Text>
          <Text style={styles.defaultTag}>Only</Text>
        </View>
        <Text style={styles.tagline}>Warm introductions. No cold email. No cold pitches.</Text>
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
      </View>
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
    marginBottom: 4,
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
    marginBottom: 6,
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
  tagline: {
    color: Colors.textSecondary,
    fontSize: 13,
    lineHeight: 18,
    fontFamily: Fonts.sans,
    marginBottom: 12,
    paddingRight: 40,
  },
  rule: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    marginBottom: 10,
  },
  ruleLast: { marginBottom: 0 },
  ruleIcon: {
    width: 18,
    height: 18,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 1,
  },
  ruleOk: { backgroundColor: 'rgba(214,180,119,0.2)' },
  ruleNo: { backgroundColor: 'rgba(248,113,113,0.18)' },
  ruleTxt: {
    flex: 1,
    color: Colors.textSecondary,
    fontSize: 13,
    lineHeight: 18,
    fontFamily: Fonts.sans,
  },
  ruleTxtNo: { color: Colors.textMuted },
});
