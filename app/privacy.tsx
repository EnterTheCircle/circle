import React from 'react';
import { Linking, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Colors, Fonts, Spacing } from '@/constants/theme';
import { PRIVACY_POLICY_URL } from '@/lib/joinUrl';

const SECTIONS: { title: string; body: string }[] = [
  {
    title: 'What we collect',
    body: 'Phone number (account key), optional email, name, date of birth (age check only), profile photo, city, profession, interests, Open to topics, device contacts you choose to share for matching, push tokens, and usage events needed to run Circle Pulse and intros.',
  },
  {
    title: 'How we use it',
    body: 'To create your account, confirm you are 18+, show people you know, power warm introductions, deliver Circle Pulse and push alerts, and keep the product secure. We do not sell your personal data.',
  },
  {
    title: 'Who can see what',
    body: 'Direct Circle connections see more of your profile. Date of birth is never shown to other members. Friends-of-friends follow your privacy toggles (including Ghost mode). Pulse stays between participants. Contact details you type in a Pulse are shared only with that person.',
  },
  {
    title: 'Retention & deletion',
    body: 'You can delete your account anytime in Profile → Delete account. That removes your profile, sessions, Circle links, Known links, intros, Pulse, and push tokens from our systems.',
  },
  {
    title: 'Contact',
    body: 'Questions about privacy: surya.khannaa@gmail.com',
  },
];

export default function PrivacyPolicyScreen() {
  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Text style={styles.title}>Privacy Policy</Text>
      <Text style={styles.updated}>Last updated · Dec 2026</Text>
      <Pressable onPress={() => void Linking.openURL(PRIVACY_POLICY_URL)} hitSlop={8}>
        <Text style={styles.link}>{PRIVACY_POLICY_URL}</Text>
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
