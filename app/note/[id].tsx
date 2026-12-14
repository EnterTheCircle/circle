import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Keyboard,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Stack, useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Avatar, Chip } from '@/components/ui';
import { Colors, Fonts, Spacing } from '@/constants/theme';
import { getPerson } from '@/constants/mockData';
import { useApp } from '@/context/AppContext';
import { api, type NoteThreadDto } from '@/lib/api';
import { hasRealPhoto } from '@/lib/avatars';
import { getApiToken } from '@/lib/circleAuth';
import { hapticLight, hapticSuccess, hapticWarning } from '@/lib/feedback';
import { OPEN_TO_OPTIONS, openToLabel, parseOpenTo, promptForChip } from '@/lib/openTo';

const MAX = 240;

export default function NoteScreen() {
  const { id, peerId, introId } = useLocalSearchParams<{
    id: string;
    peerId?: string;
    introId?: string;
  }>();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const scrollRef = useRef<{ scrollToEnd: (opts?: { animated?: boolean }) => void } | null>(null);
  const { showToast, refreshNotes } = useApp();
  const [thread, setThread] = useState<NoteThreadDto | null>(null);
  const [draft, setDraft] = useState('');
  const [gate, setGate] = useState('');
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [kb, setKb] = useState(0);

  useEffect(() => {
    const showEvt = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvt = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const show = Keyboard.addListener(showEvt, (e) => setKb(e.endCoordinates.height));
    const hide = Keyboard.addListener(hideEvt, () => setKb(0));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);

  const load = useCallback(async (opts?: { quiet?: boolean }) => {
    const token = await getApiToken();
    if (!token) {
      setLoading(false);
      return;
    }
    if (id && id !== 'new') {
      const res = await api.note(token, id);
      if (res.ok) setThread(res.thread);
      else if (!opts?.quiet)
        showToast(
          /not found|404|cannot/i.test(res.error)
            ? 'Couldn’t open this yet. Try again in a moment.'
            : res.error
        );
      setLoading(false);
      return;
    }
    if (!peerId) {
      setLoading(false);
      return;
    }
    const res = await api.openNote(token, { peerId, introId });
    if (!res.ok) {
      if (!opts?.quiet)
        showToast(
          /not found|404|cannot/i.test(res.error)
            ? 'Couldn’t open this yet. Try again in a moment.'
            : res.error
        );
      setLoading(false);
      return;
    }
    setThread(res.thread);
    setLoading(false);
    router.replace({ pathname: '/note/[id]', params: { id: res.thread.id } });
  }, [id, introId, peerId, router, showToast]);

  useFocusEffect(
    useCallback(() => {
      void load();
      const t = setInterval(() => void load({ quiet: true }), 4000);
      return () => clearInterval(t);
    }, [load])
  );

  useEffect(() => {
    const t = setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 80);
    return () => clearTimeout(t);
  }, [thread?.messages.length, kb]);

  const send = async () => {
    if (!thread || busy) return;
    const text = draft.trim();
    if (!text) return;
    hapticLight();
    setBusy(true);
    setGate('');
    try {
      const token = await getApiToken();
      if (!token) return;
      const res = await api.sendNote(token, thread.id, text);
      if (!res.ok) {
        hapticWarning();
        setGate(res.error);
        return;
      }
      hapticSuccess();
      setDraft('');
      setThread(res.thread);
      void refreshNotes();
    } finally {
      setBusy(false);
    }
  };

  const closeChat = () => {
    if (!thread || thread.status === 'closed' || busy) return;
    const name = thread.peer?.firstName || 'them';
    Alert.alert(
      'Close chat?',
      `You and ${name} won’t be able to send notes here until someone opens a new one.`,
      [
        { text: 'Keep open', style: 'cancel' },
        {
          text: 'Close chat',
          style: 'destructive',
          onPress: () => {
            void (async () => {
              setBusy(true);
              try {
                const token = await getApiToken();
                if (!token) return;
                const res = await api.closeNote(token, thread.id);
                if (!res.ok) {
                  hapticWarning();
                  showToast(
                    /404|not found|cannot post/i.test(res.error)
                      ? 'Close isn’t live on the API yet — redeploy circle-api.'
                      : res.error
                  );
                  return;
                }
                hapticSuccess();
                setThread(res.thread);
                void refreshNotes();
                showToast('Chat closed');
                router.back();
              } finally {
                setBusy(false);
              }
            })();
          },
        },
      ]
    );
  };

  const livePeer = thread?.peer?.id ? getPerson(thread.peer.id) : undefined;
  const peer = thread?.peer;
  const peerPhoto =
    (hasRealPhoto(livePeer?.photo) ? livePeer?.photo : '') ||
    (hasRealPhoto(peer?.photo) ? peer?.photo : '');
  const closed = thread?.status === 'closed';
  const locked = !!thread && (!thread.canSend || closed);
  const title = peer?.firstName || 'Note';
  const theirChips = parseOpenTo(thread?.openTo);

  const emptyHint = useMemo(() => {
    if (!peer) return '';
    return `${peer.firstName} is open to ${theirChips.map(openToLabel).join(', ').toLowerCase()}.`;
  }, [peer, theirChips]);

  return (
    <View style={styles.screen}>
      <Stack.Screen
        options={{
          headerBackVisible: false,
          headerLeft: () => (
            <Pressable
              onPress={() => router.back()}
              hitSlop={10}
              accessibilityLabel="Back"
              style={styles.headerIconBtn}
            >
              <Ionicons name="chevron-back" size={22} color={Colors.text} />
            </Pressable>
          ),
          headerTitle: () => (
            <Pressable
              onPress={() => peer?.id && router.push(`/person/${peer.id}`)}
              style={styles.head}
            >
              <Avatar
                initials={(peer?.firstName?.[0] || '?').toUpperCase()}
                photo={peerPhoto}
                size={28}
              />
              <Text style={styles.headName} numberOfLines={1}>
                {title}
              </Text>
            </Pressable>
          ),
          headerRight: () =>
            thread && !closed ? (
              <Pressable
                onPress={closeChat}
                hitSlop={10}
                disabled={busy}
                accessibilityLabel="Close chat"
                style={styles.headerIconBtn}
              >
                <Ionicons name="close" size={22} color={Colors.text} />
              </Pressable>
            ) : (
              <View style={styles.headerIconSpacer} />
            ),
        }}
      />

      {loading && !thread ? (
        <View style={styles.loading}>
          <ActivityIndicator color={Colors.accent} />
        </View>
      ) : (
        <>
          <View style={styles.meta}>
            <Text style={styles.metaLabel}>
              {peer?.firstName || 'This person'} is open to
            </Text>
            <View style={styles.chips}>
              {OPEN_TO_OPTIONS.map((o) => (
                <Chip
                  key={o.id}
                  label={o.label}
                  active={theirChips.includes(o.id)}
                  onPress={() => {
                    if (locked || !theirChips.includes(o.id)) return;
                    hapticLight();
                    setDraft(promptForChip(o.id));
                    setGate('');
                  }}
                />
              ))}
            </View>
            <Text style={styles.metaHint}>
              No more than two in a row.{'\n'}
              Off-topic never reaches them.
            </Text>
          </View>

          <ScrollView
            ref={scrollRef as never}
            style={styles.flex}
            contentContainerStyle={styles.bubbles}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="interactive"
            onContentSizeChange={() => scrollRef.current?.scrollToEnd({ animated: false })}
          >
            {(thread?.messages || []).length === 0 ? (
              <Text style={styles.empty}>{emptyHint}</Text>
            ) : (
              (thread?.messages || []).map((m) => (
                <View key={m.id} style={[styles.bubbleRow, m.fromMe && styles.bubbleRowMine]}>
                  {!m.fromMe && peer ? (
                    <Avatar
                      initials={(peer.firstName[0] || '?').toUpperCase()}
                      photo={peerPhoto}
                      size={26}
                    />
                  ) : null}
                  <View style={[styles.bubble, m.fromMe ? styles.mine : styles.theirs]}>
                    <Text style={styles.bubbleTxt}>{m.body}</Text>
                  </View>
                </View>
              ))
            )}
          </ScrollView>

          <View
            style={[
              styles.composer,
              { paddingBottom: kb > 0 ? 10 : Math.max(insets.bottom, 12), marginBottom: kb },
            ]}
          >
            {gate ? <Text style={styles.gate}>{gate}</Text> : null}
            {closed ? (
              <Text style={styles.wait}>Chat closed. Open a new note to continue.</Text>
            ) : thread?.waitingOnThem ? (
              <Text style={styles.wait}>Waiting for {peer?.firstName || 'them'} to reply</Text>
            ) : thread?.status === 'expired' ? (
              <Text style={styles.wait}>This conversation ended</Text>
            ) : null}
            <View style={styles.row}>
              <TextInput
                value={draft}
                onChangeText={(t) => {
                  setDraft(t.slice(0, MAX));
                  if (gate) setGate('');
                }}
                placeholder={locked ? 'Waiting on them' : `Write to ${peer?.firstName || 'them'}`}
                placeholderTextColor={Colors.textMuted}
                style={styles.input}
                multiline
                maxLength={MAX}
                editable={!locked && !busy}
                onFocus={() => setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 120)}
              />
              <Pressable
                onPress={() => void send()}
                disabled={locked || busy || !draft.trim()}
                style={[styles.send, (!draft.trim() || locked || busy) && styles.sendOff]}
              >
                <Ionicons name="arrow-up" size={18} color={Colors.bg} />
              </Pressable>
            </View>
            {draft.length > 160 ? (
              <Text style={styles.count}>{MAX - draft.length}</Text>
            ) : null}
          </View>
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.bg },
  flex: { flex: 1 },
  loading: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  head: { flexDirection: 'row', alignItems: 'center', gap: 8, maxWidth: 220 },
  headName: { color: Colors.text, fontSize: 17, fontFamily: Fonts.sansSemi },
  headerIconBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Colors.bgElevated,
    borderWidth: 1,
    borderColor: Colors.borderStrong,
  },
  headerIconSpacer: { width: 36, height: 36 },
  meta: {
    paddingHorizontal: Spacing.lg,
    paddingTop: 10,
    paddingBottom: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Colors.border,
    gap: 8,
  },
  metaLabel: {
    color: Colors.textMuted,
    fontSize: 11,
    letterSpacing: 0.6,
    textTransform: 'uppercase',
    fontFamily: Fonts.sans,
  },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  metaHint: { color: Colors.textMuted, fontSize: 12, lineHeight: 16, fontFamily: Fonts.sans },
  bubbles: { paddingHorizontal: Spacing.lg, paddingTop: 16, paddingBottom: 20, gap: 10, flexGrow: 1 },
  empty: {
    color: Colors.textMuted,
    fontSize: 14,
    lineHeight: 20,
    fontFamily: Fonts.sans,
    paddingTop: 8,
  },
  bubbleRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 8, maxWidth: '88%' },
  bubbleRowMine: { alignSelf: 'flex-end', maxWidth: '82%' },
  bubble: {
    borderRadius: 18,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  mine: { backgroundColor: Colors.accentSoft },
  theirs: { backgroundColor: Colors.bgCard, borderWidth: 1, borderColor: Colors.border },
  bubbleTxt: { color: Colors.text, fontSize: 16, lineHeight: 22, fontFamily: Fonts.sans },
  composer: {
    paddingHorizontal: Spacing.lg,
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: Colors.border,
    backgroundColor: Colors.bg,
  },
  gate: { color: Colors.warning, fontSize: 13, marginBottom: 8, lineHeight: 18 },
  wait: { color: Colors.textMuted, fontSize: 13, marginBottom: 8 },
  row: { flexDirection: 'row', alignItems: 'flex-end', gap: 10 },
  input: {
    flex: 1,
    minHeight: 44,
    maxHeight: 120,
    borderWidth: 1,
    borderColor: Colors.borderStrong,
    borderRadius: 22,
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 12,
    color: Colors.text,
    fontSize: 16,
    fontFamily: Fonts.sans,
  },
  send: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: Colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  sendOff: { opacity: 0.35 },
  count: { color: Colors.textMuted, fontSize: 11, marginTop: 6, textAlign: 'right' },
});
