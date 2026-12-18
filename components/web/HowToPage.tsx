import React, { useCallback, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Logo } from '@/components/Logo';
import { Colors, Fonts, Radii } from '@/constants/theme';
import { useApp } from '@/context/AppContext';

const STEPS = [
  {
    icon: 'planet-outline' as const,
    kicker: 'Orbit',
    title: 'Your people, not a feed',
    body: 'Everyone you actually know sits on an orbit around you.',
    points: ['Direct = people you know', 'In reach = who they know', 'Tap a face to open them'],
  },
  {
    icon: 'people-outline' as const,
    kicker: 'Known',
    title: 'Know them',
    body: 'Save as Known anytime. When you both add each other, you’re in Circle. You can also meet in person with QR or a phrase.',
    points: ['Add contacts as Known', 'Both add each other → Circle', 'Or meet in person with QR or phrase'],
  },
  {
    icon: 'git-network-outline' as const,
    kicker: 'Intros',
    title: 'Ask the mutual',
    body: 'Need a warm path? Ask someone you already trust.',
    points: ['No cold DMs', 'Message in Circle Pulse', 'Paths, not posts'],
  },
];

export default function HowToWeb() {
  const { completeHowTo } = useApp();
  const [step, setStep] = useState(0);
  const finishing = useRef(false);
  const safeStep = Math.max(0, Math.min(STEPS.length - 1, step));
  const current = STEPS[safeStep];
  const isLast = safeStep === STEPS.length - 1;

  const finish = useCallback(async () => {
    if (finishing.current) return;
    finishing.current = true;
    try {
      await completeHowTo();
      router.replace('/setup-profile');
    } catch {
      finishing.current = false;
    }
  }, [completeHowTo]);

  return (
    <View style={styles.page}>
      <View style={styles.top}>
        <Logo size={28} compact />
        <Pressable
          onPress={() => void finish()}
          hitSlop={16}
          accessibilityRole="button"
          accessibilityLabel="Skip how-to"
          style={({ pressed }) => [styles.skipHit, pressed && { opacity: 0.7 }]}
        >
          <Text style={styles.skip}>Skip</Text>
        </Pressable>
      </View>

      <View style={styles.progressRow}>
        {STEPS.map((s, i) => (
          <Pressable
            key={s.kicker}
            onPress={() => setStep(i)}
            style={[styles.seg, i === safeStep && styles.segOn, i < safeStep && styles.segDone]}
          />
        ))}
      </View>

      <View style={styles.card}>
        <View style={styles.cardHead}>
          <View style={styles.iconWrap}>
            <Ionicons name={current.icon} size={24} color={Colors.accent} />
          </View>
          <Text style={styles.stepLabel}>
            {current.kicker} · {safeStep + 1} / {STEPS.length}
          </Text>
        </View>
        <Text style={styles.cardTitle}>{current.title}</Text>
        <Text style={styles.body}>{current.body}</Text>
        <View style={styles.points}>
          {current.points.map((p) => (
            <Text key={p} style={styles.point}>
              · {p}
            </Text>
          ))}
        </View>
      </View>

      <View style={styles.footer}>
        {safeStep > 0 ? (
          <Pressable
            onPress={() => setStep((s) => Math.max(0, s - 1))}
            style={styles.backBtn}
            accessibilityRole="button"
          >
            <Text style={styles.backTxt}>Back</Text>
          </Pressable>
        ) : (
          <View style={styles.backSpacer} />
        )}
        <Pressable
          onPress={() =>
            isLast ? void finish() : setStep((s) => Math.min(STEPS.length - 1, s + 1))
          }
          style={({ pressed }) => [styles.nextBtn, pressed && { opacity: 0.85 }]}
        >
          <Text style={styles.nextTxt}>{isLast ? 'Set up your profile' : 'Next'}</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  page: {
    flex: 1,
    backgroundColor: Colors.bg,
    paddingHorizontal: 48,
    paddingVertical: 36,
    maxWidth: 720,
    width: '100%',
    alignSelf: 'center',
  },
  top: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  skipHit: {
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: Radii.md,
    borderWidth: 1,
    borderColor: Colors.borderStrong,
    backgroundColor: Colors.bgCard,
  },
  skip: { color: Colors.textSecondary, fontWeight: '700', fontSize: 14 },
  progressRow: { flexDirection: 'row', marginTop: 22, marginBottom: 16, gap: 6 },
  seg: { flex: 1, height: 3, borderRadius: 2, backgroundColor: Colors.borderStrong },
  segOn: { backgroundColor: Colors.accent },
  segDone: { backgroundColor: 'rgba(214,180,119,0.45)' },
  card: {
    backgroundColor: Colors.bgCard,
    borderRadius: Radii.xl,
    borderWidth: 1,
    borderColor: 'rgba(214,180,119,0.32)',
    padding: 24,
  },
  cardHead: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 14 },
  iconWrap: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: Colors.accentSoft,
    borderWidth: 1,
    borderColor: 'rgba(214,180,119,0.45)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepLabel: {
    color: Colors.accent,
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.8,
    textTransform: 'uppercase',
  },
  cardTitle: {
    color: Colors.text,
    fontFamily: Fonts.serifBold,
    fontSize: 26,
    letterSpacing: -0.4,
  },
  body: { color: Colors.textSecondary, fontSize: 15, lineHeight: 23, marginTop: 10 },
  points: { marginTop: 16, gap: 6 },
  point: { color: Colors.text, fontSize: 14, lineHeight: 20 },
  footer: { flexDirection: 'row', marginTop: 20, alignItems: 'center', gap: 12 },
  backBtn: {
    flex: 1,
    paddingVertical: 14,
    borderRadius: Radii.md,
    borderWidth: 1,
    borderColor: Colors.borderStrong,
    alignItems: 'center',
  },
  backSpacer: { flex: 1 },
  backTxt: { color: Colors.textSecondary, fontSize: 15, fontWeight: '600' },
  nextBtn: {
    flex: 1.5,
    paddingVertical: 14,
    borderRadius: Radii.md,
    backgroundColor: Colors.accent,
    alignItems: 'center',
  },
  nextTxt: { color: Colors.bg, fontSize: 15, fontWeight: '700' },
});
