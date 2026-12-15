import React from 'react';
import { Linking, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Colors, Fonts, Spacing } from '@/constants/theme';
import { TERMS_OF_USE_URL } from '@/lib/joinUrl';

const SECTIONS: { title: string; body: string }[] = [
  {
    title: 'The product',
    body: 'Circle helps you see real-world connections and ask for warm introductions. Reach-out happens in Circle Pulse — warm intros, no cold email or cold pitches.',
  },
  {
    title: 'Your account',
    body: 'You must use a phone number you control and be at least 18. Keep your login secure. You are responsible for content you send in Pulse and intro requests.',
  },
  {
    title: 'Acceptable use',
    body: 'No spam, harassment, scraping, impersonation, or attempts to bypass privacy or Pulse gating. We may suspend accounts that break these rules.',
  },
  {
    title: 'Availability',
    body: 'Circle is provided as-is. Features may change. We are not liable for missed introductions or third-party actions.',
  },
  {
    title: 'Contact',
    body: 'Questions: surya.khannaa@gmail.com',
  },
];

export default function TermsScreen() {
  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Text style={styles.title}>Terms of Use</Text>
      <Text style={styles.updated}>Last updated · Dec 2026</Text>
      <Pressable onPress={() => void Linking.openURL(TERMS_OF_USE_URL)} hitSlop={8}>
        <Text style={styles.link}>{TERMS_OF_USE_URL}</Text>
      </Pressable>
      {SECTIONS.map((s) => (
        <View key={s.title} style={styles.block}>
          <Text style={styles.h}>{s.title}</Text>
          <Text style={styles.p}>{s.body}</Text>
        </View>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.bg },
  content: { padding: Spacing.lg, paddingBottom: 48 },
  title: {
    color: Colors.text,
    fontFamily: Fonts.serifBold,
    fontSize: 28,
    marginBottom: 6,
  },
  updated: { color: Colors.textMuted, fontSize: 12, marginBottom: 8 },
  link: {
    color: Colors.accent,
    fontSize: 12,
    marginBottom: 22,
  },
  block: { marginBottom: 18 },
  h: {
    color: Colors.accent,
    fontSize: 13,
    fontWeight: '700',
    letterSpacing: 0.4,
    textTransform: 'uppercase',
    marginBottom: 6,
  },
  p: { color: Colors.textSecondary, fontSize: 15, lineHeight: 22 },
});
