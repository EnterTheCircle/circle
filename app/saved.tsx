import React, { useCallback, useMemo, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { Avatar, Chip } from '@/components/ui';
import { ListCta, PersonListCard } from '@/components/PersonListCard';
import {
  SAVED_CATEGORIES,
  SavedCategory,
  getPerson,
  isIdentityHidden,
  privacyPublicLine,
} from '@/constants/mockData';
import { Colors, Spacing } from '@/constants/theme';
import { useApp } from '@/context/AppContext';
import { personWorkLine } from '@/lib/profileDisplay';

export default function SavedScreen() {
  const { saved, removeSaved, moveSaved, refreshNetwork } = useApp();
  const router = useRouter();

  useFocusEffect(
    useCallback(() => {
      void refreshNetwork();
    }, [refreshNetwork])
  );
  const [category, setCategory] = useState<SavedCategory | 'All'>('All');
  const [movingId, setMovingId] = useState<string | null>(null);

  const list = useMemo(
    () =>
      saved.filter((s) => category === 'All' || s.category === category),
    [saved, category]
  );

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={{ padding: Spacing.lg, paddingBottom: 40 }}
      showsVerticalScrollIndicator={false}
    >
      <Text style={styles.note}>Connected to your world through someone you know.</Text>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 14 }}>
        <Chip label="All" active={category === 'All'} onPress={() => setCategory('All')} />
        {SAVED_CATEGORIES.map((c) => (
          <Chip key={c} label={c} active={category === c} onPress={() => setCategory(c)} />
        ))}
      </ScrollView>

      {list.map((item) => {
        const person = getPerson(item.personId);
        if (!person) return null;
        const hidden = isIdentityHidden(person);
        const role = hidden
          ? privacyPublicLine(person)
          : personWorkLine(person) || null;
        return (
          <PersonListCard
            key={item.personId}
            avatar={
              <Avatar
                initials={hidden ? '?' : person.initials}
                color={hidden ? '#64748B' : person.color}
                size={46}
                photo={hidden ? undefined : person.photo}
              />
            }
            title={hidden ? 'Confidential' : person.name}
            titleGhost={hidden}
            subtitle={[role, item.category].filter(Boolean).join(' · ')}
            right={
              <ListCta
                title="View"
                onPress={() => router.push(`/person/${person.id}`)}
              />
            }
            onPress={() => router.push(`/person/${person.id}`)}
            footer={
              <>
                {item.note ? <Text style={styles.noteLine}>{item.note}</Text> : null}
                <View style={styles.actions}>
                  <ListCta
                    title="Move"
                    variant="outline"
                    onPress={() => setMovingId(movingId === person.id ? null : person.id)}
                  />
                  <ListCta
                    title="Remove"
                    variant="outline"
                    onPress={() => removeSaved(person.id)}
                  />
                </View>
                {movingId === person.id ? (
                  <View style={styles.moveBox}>
                    <Text style={styles.moveLabel}>Move to category</Text>
                    <View style={styles.moveChips}>
                      {SAVED_CATEGORIES.map((c) => (
                        <Chip
                          key={c}
                          label={c}
                          active={item.category === c}
                          onPress={() => {
                            moveSaved(person.id, c);
                            setMovingId(null);
                          }}
                        />
                      ))}
                    </View>
                  </View>
                ) : null}
              </>
            }
          />
        );
      })}

      {list.length === 0 ? (
        <Text style={styles.empty}>No saved people in this category.</Text>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.bg },
  note: { color: Colors.textSecondary, marginBottom: 14, lineHeight: 20 },
  noteLine: { color: Colors.textMuted, marginTop: 10, fontSize: 12 },
  actions: { flexDirection: 'row', gap: 8, marginTop: 10, justifyContent: 'flex-end' },
  moveBox: { marginTop: 12 },
  moveLabel: { color: Colors.textMuted, fontSize: 11, marginBottom: 8, letterSpacing: 1 },
  moveChips: { flexDirection: 'row', flexWrap: 'wrap', gap: 4 },
  empty: { color: Colors.textMuted, textAlign: 'center', marginTop: 40 },
});
