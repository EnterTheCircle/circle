import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Avatar, PrimaryButton } from '@/components/ui';
import { activeCircle } from '@/constants/mockData';
import { Colors, Radii, Spacing } from '@/constants/theme';
import { useApp } from '@/context/AppContext';
import { canMessagePerson } from '@/lib/introGate';
import { pickTodaysPerson } from '@/lib/todaysPerson';

export function TodaysPersonCard() {
  const router = useRouter();
  const { connectionRecords, markReachedOut, confirmCatchUp, showToast, intros, notes } = useApp();
  const [caughtUp, setCaughtUp] = useState(false);

  const pick = useMemo(
    () => pickTodaysPerson(activeCircle(), connectionRecords),
    [connectionRecords]
  );

  if (!pick || caughtUp) return null;
  const { person, reason } = pick;
  const showMessage =
    person.layer === 'known' || canMessagePerson(person, intros, notes);

  return (
    <View style={styles.card}>
      <Text style={styles.eyebrow}>Today&apos;s person</Text>
      <Pressable style={styles.row} onPress={() => router.push(`/person/${person.id}`)}>
        <Avatar initials={person.initials} color={person.color} photo={person.photo} size={44} />
        <View style={{ flex: 1, marginLeft: 10 }}>
          <Text style={styles.name}>{person.name}</Text>
          <Text style={styles.meta} numberOfLines={2}>
            {person.profession}
            {person.location ? ` · ${person.location}` : ''}
            {person.layer === 'known' ? ' · Known' : ''}
          </Text>
          <Text style={styles.reason}>{reason}</Text>
        </View>
      </Pressable>
      <View style={styles.actions}>
        {showMessage ? (
        <PrimaryButton
          title={person.layer === 'known' ? 'Add to Circle' : 'Message'}
          onPress={async () => {
            if (person.layer === 'known') {
              router.push({
                pathname: '/connect',
                params: { personId: person.id, intent: 'circle' },
              });
              return;
            }
            markReachedOut(person.id);
            router.push({
              pathname: '/pulse/[id]',
              params: { id: 'new', peerId: person.id },
            });
          }}
          style={{ flex: 1 }}
        />
        ) : null}
        <PrimaryButton
          title="We caught up"
          variant="secondary"
          onPress={() => {
            confirmCatchUp(person.id);
            setCaughtUp(true);
            showToast('Caught up');
          }}
          style={{ flex: 1 }}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    marginHorizontal: 4,
    marginBottom: 8,
    padding: 12,
    borderRadius: Radii.lg,
    borderWidth: 1,
    borderColor: 'rgba(214,180,119,0.35)',
    backgroundColor: 'rgba(28,25,22,0.92)',
  },
  eyebrow: {
    color: Colors.accent,
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1,
    marginBottom: 8,
  },
  row: { flexDirection: 'row', alignItems: 'center' },
  name: { color: Colors.text, fontWeight: '800', fontSize: 16 },
  meta: { color: Colors.textSecondary, fontSize: 12, marginTop: 2 },
  reason: { color: Colors.textMuted, fontSize: 12, marginTop: 4, lineHeight: 16 },
  actions: { flexDirection: 'row', gap: 8, marginTop: 10 },
});
