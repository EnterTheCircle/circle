import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useRouter } from 'expo-router';
import { PrimaryButton } from '@/components/ui';
import { Colors, Radii } from '@/constants/theme';
import { useApp } from '@/context/AppContext';

const COACH_KEY = 'circle.coach.addfive.v1';

/** First-run empty-orbit coach — opens contacts. */
export function EmptyStateCoach() {
  const router = useRouter();
  const { knownPeople } = useApp();
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const done = await AsyncStorage.getItem(COACH_KEY);
      if (!cancelled && !done) setVisible(true);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  if (knownPeople.length >= 5 && visible) {
    setVisible(false);
  }

  useEffect(() => {
    if (knownPeople.length >= 5) {
      void AsyncStorage.setItem(COACH_KEY, 'done');
    }
  }, [knownPeople.length]);

  if (!visible || knownPeople.length >= 5) return null;

  return (
    <View style={styles.card}>
      <Pressable
        onPress={() => {
          setVisible(false);
          void AsyncStorage.setItem(COACH_KEY, 'done');
        }}
        hitSlop={12}
        style={styles.x}
      >
        <Text style={styles.xTxt}>✕</Text>
      </Pressable>
      <Text style={styles.title}>Start with people you know</Text>
      <Text style={styles.body}>
        Save contacts as Known. Move to Circle when you both confirm with a phrase or QR.
      </Text>
      <PrimaryButton
        title="Open contacts"
        onPress={() => {
          void AsyncStorage.setItem(COACH_KEY, 'done');
          setVisible(false);
          router.push('/connect-contacts');
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    marginHorizontal: 4,
    marginBottom: 8,
    padding: 14,
    borderRadius: Radii.lg,
    borderWidth: 1,
    borderColor: 'rgba(214,180,119,0.45)',
    backgroundColor: 'rgba(28,25,22,0.96)',
  },
  x: { position: 'absolute', right: 10, top: 8, zIndex: 2 },
  xTxt: { color: Colors.textMuted, fontSize: 14, fontWeight: '700' },
  title: { color: Colors.text, fontWeight: '800', fontSize: 16, paddingRight: 20 },
  body: { color: Colors.textSecondary, marginTop: 4, marginBottom: 12, fontSize: 13, lineHeight: 18 },
});
