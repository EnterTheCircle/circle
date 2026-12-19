import React, { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useRouter } from 'expo-router';
import { Avatar, PrimaryButton } from '@/components/ui';
import { Colors, Radii, Spacing } from '@/constants/theme';
import { useApp } from '@/context/AppContext';
import { api, type HeldNoteDto } from '@/lib/api';
import { getApiToken } from '@/lib/circleAuth';

function ago(ms: number) {
  const mins = Math.max(1, Math.round((Date.now() - ms) / 60000));
  if (mins < 60) return `${mins}m`;
  const hrs = Math.round(mins / 60);
  if (hrs < 24) return `${hrs}h`;
  return `${Math.round(hrs / 24)}d`;
}

export default function PulseHeldScreen() {
  const router = useRouter();
  const { showToast, refreshNotes } = useApp();
  const [held, setHeld] = useState<HeldNoteDto[] | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [offer, setOffer] = useState<{ topicId: string; sentence: string } | null>(null);
  const [offerBusy, setOfferBusy] = useState(false);

  const load = useCallback(async () => {
    const token = await getApiToken();
    if (!token) {
      setHeld([]);
      return;
    }
    const res = await api.heldNotes(token);
    setHeld(res.ok ? res.held : []);
  }, []);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load])
  );

  const decide = async (item: HeldNoteDto, decision: 'let_through' | 'not_now') => {
    if (busyId) return;
    setBusyId(item.id);
    try {
      const token = await getApiToken();
      if (!token) return;
      const res = await api.decideHeldNote(token, item.id, decision);
      if (!res.ok) {
        showToast(res.error || 'Couldn’t update that note.', { tone: 'error' });
        return;
      }
      setHeld((prev) => (prev || []).filter((h) => h.id !== item.id));
      if (decision === 'let_through') {
        showToast(`Delivered to your Pulse with ${item.sender.firstName}`, { tone: 'warm' });
        void refreshNotes();
        if (res.suggestion && res.topicId) {
          setOffer({ topicId: res.topicId, sentence: res.suggestion });
        }
      }
    } finally {
      setBusyId(null);
    }
  };

  const addRule = async () => {
    if (!offer || offerBusy) return;
    setOfferBusy(true);
    try {
      const token = await getApiToken();
      if (!token) return;
      const res = await api.addCustomTopicRule(token, offer.topicId, offer.sentence);
      if (!res.ok) {
        showToast(res.error || 'Couldn’t add that.', { tone: 'error' });
        return;
      }
      showToast('Added to your rules', { tone: 'warm' });
      setOffer(null);
    } finally {
      setOfferBusy(false);
    }
  };

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={{ padding: Spacing.lg, paddingBottom: 48, gap: 12 }}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          tintColor={Colors.accent}
          onRefresh={() => {
            setRefreshing(true);
            void load().finally(() => setRefreshing(false));
          }}
        />
      }
    >
      <Text style={styles.sub}>Held for you · not delivered</Text>

      {offer ? (
        <View style={styles.offer}>
          <Text style={styles.offerTitle}>Add to my rules?</Text>
          <Text style={styles.offerTxt}>“{offer.sentence}”</Text>
          <View style={styles.row}>
            <PrimaryButton title="No thanks" variant="ghost" onPress={() => setOffer(null)} style={styles.flex} />
            <PrimaryButton
              title={offerBusy ? 'Adding…' : 'Add'}
              onPress={() => void addRule()}
              disabled={offerBusy}
              style={styles.flex}
            />
          </View>
        </View>
      ) : null}

      {held === null ? (
        <ActivityIndicator color={Colors.accent} style={{ marginTop: 24 }} />
      ) : held.length === 0 ? (
        <View style={styles.empty}>
          <Ionicons name="file-tray-outline" size={22} color={Colors.textMuted} />
          <Text style={styles.emptyTxt}>Nothing held. Notes that miss your topics wait here for 14 days.</Text>
        </View>
      ) : (
        held.map((h) => (
          <View key={h.id} style={styles.card}>
            <View style={styles.head}>
              <Avatar initials={(h.sender.firstName[0] || '?').toUpperCase()} photo={h.sender.photo} size={30} />
              <Text style={styles.name} numberOfLines={1}>
                {h.sender.name}
              </Text>
              <Text style={styles.when}>{ago(h.createdAt)}</Text>
            </View>
            <Text style={styles.body}>{h.body}</Text>
            {h.reason ? (
              <Text style={styles.reason}>
                {h.topicLabel ? `${h.topicLabel} · ` : ''}
                {h.reason}
              </Text>
            ) : null}
            <View style={styles.row}>
              <PrimaryButton
                title="Not now"
                variant="ghost"
                onPress={() => void decide(h, 'not_now')}
                disabled={busyId === h.id}
                style={styles.flex}
              />
              <PrimaryButton
                title={busyId === h.id ? 'Sending…' : 'Let it through'}
                onPress={() => void decide(h, 'let_through')}
                disabled={busyId === h.id}
                style={styles.flex}
              />
            </View>
          </View>
        ))
      )}

      <Pressable
        onPress={() => router.push('/open-to-topics')}
        style={styles.link}
        accessibilityRole="button"
      >
        <Text style={styles.linkTxt}>Edit your Pulse topics</Text>
      </Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.bg },
  flex: { flex: 1 },
  sub: {
    color: Colors.textMuted,
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.4,
    textTransform: 'uppercase',
  },
  row: { flexDirection: 'row', gap: 10 },
  card: {
    padding: 14,
    borderRadius: Radii.md,
    backgroundColor: Colors.bgCard,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Colors.border,
    gap: 10,
  },
  head: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  name: { flex: 1, color: Colors.text, fontSize: 15, fontWeight: '600' },
  when: { color: Colors.textMuted, fontSize: 12 },
  body: { color: Colors.text, fontSize: 15, lineHeight: 21 },
  reason: { color: Colors.textSecondary, fontSize: 13, lineHeight: 18 },
  empty: { alignItems: 'center', gap: 8, paddingVertical: 32 },
  emptyTxt: { color: Colors.textMuted, fontSize: 14, textAlign: 'center', lineHeight: 20 },
  offer: {
    padding: 14,
    borderRadius: Radii.md,
    backgroundColor: Colors.accentSoft,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Colors.borderStrong,
    gap: 8,
  },
  offerTitle: { color: Colors.accent, fontSize: 15, fontWeight: '700' },
  offerTxt: { color: Colors.text, fontSize: 14, lineHeight: 20 },
  link: { alignSelf: 'center', paddingVertical: 10 },
  linkTxt: { color: Colors.accent, fontSize: 14, fontWeight: '600' },
});
