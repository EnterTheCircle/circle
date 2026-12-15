import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Keyboard,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Stack, useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Avatar } from '@/components/ui';
import { Colors, Fonts, Radii, Spacing } from '@/constants/theme';
import { getPerson } from '@/constants/mockData';
import { useApp } from '@/context/AppContext';
import { api, type NoteThreadDto } from '@/lib/api';
import { hasRealPhoto } from '@/lib/avatars';
import { getApiToken } from '@/lib/circleAuth';
import { hapticLight, hapticSuccess, hapticWarning } from '@/lib/feedback';
import {
  spellHighlightRuns,
  suggestNoteSpelling,
  type SpellSuggestion,
} from '@/lib/noteSpellAssist';
import {
  formatOpenTo,
  OPEN_TO_OPTIONS,
  parseOpenTo,
  promptForChip,
  type OpenToChip,
} from '@/lib/openTo';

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
  const [openError, setOpenError] = useState('');
  const [draft, setDraft] = useState('');
  const [gate, setGate] = useState('');
  const [gateCode, setGateCode] = useState('');
  const [gateBody, setGateBody] = useState('');
  const [reported, setReported] = useState(false);
  const [busy, setBusy] = useState(false);
  const [prefsBusy, setPrefsBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [kb, setKb] = useState(0);
  const [prefsOpen, setPrefsOpen] = useState(true);
  const prefsSeeded = useRef(false);
  const prefsBusyRef = useRef(false);
  const [spell, setSpell] = useState<SpellSuggestion | null>(null);
  const [spellChoice, setSpellChoice] = useState<'fixed' | 'original'>('fixed');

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
    // Don't clobber an in-flight topic toggle with a quiet poll.
    if (opts?.quiet && prefsBusyRef.current) return;
    const token = await getApiToken();
    if (!token) {
      if (!opts?.quiet) setOpenError('Sign in again to open Pulse.');
      setLoading(false);
      return;
    }
    if (id && id !== 'new') {
      const res = await api.note(token, id);
      if (res.ok) {
        if (!(opts?.quiet && prefsBusyRef.current)) {
          setThread(res.thread);
          setOpenError('');
        }
      } else if (!opts?.quiet) {
        const msg = /not found|404|cannot/i.test(res.error)
          ? 'Couldn’t open this yet. Try again in a moment.'
          : res.error;
        setOpenError(msg);
        showToast(msg);
      }
      setLoading(false);
      return;
    }
    if (!peerId) {
      if (!opts?.quiet) setOpenError('No person selected for this Pulse.');
      setLoading(false);
      return;
    }
    const res = await api.openNote(token, { peerId, introId });
    if (!res.ok) {
      if (!opts?.quiet) {
        const msg = /not found|404|cannot/i.test(res.error)
          ? 'Couldn’t open this yet. Try again in a moment.'
          : res.error;
        setOpenError(msg);
        showToast(msg);
      }
      setLoading(false);
      return;
    }
    setThread(res.thread);
    setOpenError('');
    setLoading(false);
    router.replace({ pathname: '/pulse/[id]', params: { id: res.thread.id } });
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

  // Fresh thread id → re-seed prefs open state (open when empty, collapsed once chatting).
  useEffect(() => {
    prefsSeeded.current = false;
  }, [thread?.id]);

  useEffect(() => {
    if (!thread || prefsSeeded.current) return;
    prefsSeeded.current = true;
    setPrefsOpen((thread.messages || []).length === 0);
  }, [thread]);

  const clearGate = () => {
    setGate('');
    setGateCode('');
    setGateBody('');
    setReported(false);
  };

  const clearSpell = () => {
    setSpell(null);
    setSpellChoice('fixed');
  };

  const chosenSpellText = () => {
    if (!spell) return draft.trim();
    return (spellChoice === 'fixed' ? spell.corrected : spell.original).trim();
  };

  const deliver = async (text: string) => {
    if (!thread || busy) return;
    const body = text.trim();
    if (!body) return;
    hapticLight();
    setBusy(true);
    clearGate();
    clearSpell();
    try {
      const token = await getApiToken();
      if (!token) return;
      const res = await api.sendNote(token, thread.id, body);
      if (!res.ok) {
        hapticWarning();
        setGate(res.error);
        setGateCode(res.code || '');
        setGateBody(body);
        setReported(false);
        setDraft(body);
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

  /** Spelling check first (quiet when clean) → then gate on the chosen text. */
  const send = async () => {
    if (!thread || busy) return;
    const text = draft.trim();
    if (!text) return;

    if (spell) {
      await deliver(chosenSpellText());
      return;
    }

    const suggestion = suggestNoteSpelling(text);
    if (suggestion) {
      hapticLight();
      setSpell(suggestion);
      setSpellChoice('fixed');
      return;
    }
    await deliver(text);
  };

  const reportMistake = async () => {
    if (!thread || busy || reported || !gateBody) return;
    setBusy(true);
    try {
      const token = await getApiToken();
      if (!token) return;
      const res = await api.reportNoteGate(token, thread.id, {
        body: gateBody,
        code: gateCode,
        reason: gate,
      });
      if (!res.ok) {
        hapticWarning();
        showToast(res.error || 'Couldn’t send report. Try again.');
        return;
      }
      hapticSuccess();
      setReported(true);
      showToast('Thanks — we’ll take a look');
    } finally {
      setBusy(false);
    }
  };

  const closeChat = () => {
    if (!thread || thread.status === 'closed' || busy) return;
    const name = thread.peer?.firstName || 'them';
    Alert.alert(
      'Close chat?',
      `This conversation will stop. You or ${name} can start a new Pulse later if you both still want to talk.`,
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
                      ? 'Couldn’t close chat yet — try again in a minute.'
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
  const theirChips = parseOpenTo(thread?.openTo);
  const myChips = parseOpenTo(thread?.myOpenTo);
  const openTopics = useMemo(
    () => OPEN_TO_OPTIONS.filter((o) => theirChips.includes(o.id)),
    [theirChips]
  );
  const locked =
    !!thread && (!thread.canSend || closed || openTopics.length === 0);
  const title = peer?.firstName || 'Pulse';
  const openSummary = useMemo(() => {
    const mine = myChips.map((id) => OPEN_TO_OPTIONS.find((o) => o.id === id)?.short || id);
    const theirs = theirChips.map((id) => OPEN_TO_OPTIONS.find((o) => o.id === id)?.short || id);
    const you = mine.length ? `You · ${mine.join(' · ')}` : 'You · none';
    const them = theirs.length ? `They · ${theirs.join(' · ')}` : 'They · none';
    return `${you}  ·  ${them}`;
  }, [myChips, theirChips]);

  const pickTopic = (id: string) => {
    if (locked) return;
    if (!theirChips.includes(id as OpenToChip)) {
      showToast(`They’re not open to that here`);
      return;
    }
    hapticLight();
    setDraft(promptForChip(id));
    clearGate();
    setPrefsOpen(false);
  };

  const toggleMyTopic = async (id: OpenToChip) => {
    if (!thread || prefsBusy || closed || thread.relationshipEnded) return;
    const next = myChips.includes(id)
      ? myChips.filter((c) => c !== id)
      : [...myChips, id];
    if (!next.length) {
      showToast('Keep at least one topic on');
      return;
    }
    hapticLight();
    const openTo = formatOpenTo(next);
    const prev = thread;
    setThread({ ...thread, myOpenTo: openTo });
    prefsBusyRef.current = true;
    setPrefsBusy(true);
    try {
      const token = await getApiToken();
      if (!token) {
        setThread(prev);
        showToast('Sign in again');
        return;
      }
      const res = await api.updateNoteOpenTo(token, thread.id, openTo);
      if (!res.ok) {
        setThread(prev);
        showToast(res.error || 'Could not update topics');
        return;
      }
      setThread(res.thread);
      void refreshNotes();
    } finally {
      prefsBusyRef.current = false;
      setPrefsBusy(false);
    }
  };

  const showReport =
    !!gate &&
    !!gateBody &&
    !reported &&
    gateCode !== 'waiting' &&
    gateCode !== 'empty' &&
    gateCode !== 'too_long';

  const togglePrefs = () => {
    hapticLight();
    setPrefsOpen((v) => !v);
  };

  return (
    <View style={[styles.screen, { paddingTop: insets.top }]}>
      <Stack.Screen options={{ headerShown: false }} />

      <View style={styles.header}>
        <Pressable
          onPress={() => router.back()}
          hitSlop={12}
          accessibilityLabel="Back"
          style={styles.headerIconBtn}
        >
          <Ionicons name="chevron-back" size={22} color={Colors.text} />
        </Pressable>
        <Pressable
          onPress={() => peer?.id && router.push(`/person/${peer.id}`)}
          style={styles.head}
        >
          <View style={styles.avatarRing}>
            <Avatar
              initials={(peer?.firstName?.[0] || '?').toUpperCase()}
              photo={peerPhoto}
              size={36}
            />
          </View>
          <View style={styles.headCopy}>
            <Text style={styles.headName} numberOfLines={1}>
              {title}
            </Text>
            <Text style={styles.headSub} numberOfLines={1}>
              Pulse on Circle
            </Text>
          </View>
        </Pressable>
        {thread && !closed ? (
          <Pressable
            onPress={closeChat}
            hitSlop={12}
            disabled={busy}
            accessibilityLabel="Close chat"
            style={styles.headerIconBtn}
          >
            <Ionicons name="ellipsis-horizontal" size={20} color={Colors.text} />
          </Pressable>
        ) : (
          <View style={styles.headerIconSpacer} />
        )}
      </View>

      {loading && !thread ? (
        <View style={styles.loading}>
          <ActivityIndicator color={Colors.accent} />
        </View>
      ) : !thread ? (
        <View style={styles.loading}>
          <Text style={styles.openError}>{openError || 'Couldn’t open this Pulse.'}</Text>
          <Pressable
            onPress={() => {
              setLoading(true);
              setOpenError('');
              void load();
            }}
            style={styles.retryBtn}
            accessibilityRole="button"
          >
            <Text style={styles.retryTxt}>Try again</Text>
          </Pressable>
          <Pressable onPress={() => router.back()} hitSlop={10} accessibilityRole="button">
            <Text style={styles.backLink}>Go back</Text>
          </Pressable>
        </View>
      ) : (
        <>
          <View style={styles.notesCard}>
            <Pressable
              onPress={togglePrefs}
              style={styles.notesCardHead}
              accessibilityRole="button"
              accessibilityState={{ expanded: prefsOpen }}
              accessibilityLabel="Pulse topics"
            >
              <View style={styles.pulseMark}>
                <Ionicons name="pulse-outline" size={16} color={Colors.accent} />
              </View>
              <View style={styles.notesCardHeadCopy}>
                <Text style={styles.notesCardTitle}>Pulse topics</Text>
                {!prefsOpen ? (
                  <Text style={styles.notesCardSummary} numberOfLines={2}>
                    {openSummary}
                  </Text>
                ) : (
                  <Text style={styles.notesCardSummary} numberOfLines={1}>
                    For this chat only · profile stays your default
                  </Text>
                )}
              </View>
              <Ionicons
                name={prefsOpen ? 'chevron-up' : 'chevron-down'}
                size={18}
                color={Colors.textMuted}
              />
            </Pressable>

            {prefsOpen ? (
              <>
                <Text style={styles.sectionLabel}>You receive</Text>
                <Text style={styles.sectionHint}>
                  What {peer?.firstName || 'they'} can send you here. Off topics are blocked.
                </Text>
                <View style={styles.myTopicList}>
                  {OPEN_TO_OPTIONS.map((o) => {
                    const on = myChips.includes(o.id);
                    return (
                      <View key={o.id} style={styles.myTopicRow}>
                        <View
                          style={[styles.topicIcon, on ? styles.topicIconOn : styles.topicIconOff]}
                        >
                          <Ionicons
                            name={o.icon as keyof typeof Ionicons.glyphMap}
                            size={15}
                            color={on ? Colors.accent : Colors.textMuted}
                          />
                        </View>
                        <Text
                          style={[styles.topicLabel, !on && styles.topicLabelOff]}
                          numberOfLines={2}
                        >
                          {o.label}
                        </Text>
                        <Switch
                          value={on}
                          onValueChange={() => void toggleMyTopic(o.id)}
                          disabled={prefsBusy || closed || !!thread?.relationshipEnded}
                          trackColor={{
                            false: 'rgba(255,255,255,0.12)',
                            true: 'rgba(214,180,119,0.55)',
                          }}
                          thumbColor={on ? Colors.accent : '#f4f3f4'}
                        />
                      </View>
                    );
                  })}
                </View>

                <Text style={styles.sectionLabel}>
                  {peer?.firstName ? `${peer.firstName} accepts` : 'They accept'}
                </Text>
                <Text style={styles.sectionHint}>
                  Tap an open topic to draft a starter. Their settings, not yours.
                </Text>
                <View style={styles.topicGrid}>
                  {OPEN_TO_OPTIONS.map((o) => {
                    const on = theirChips.includes(o.id);
                    return (
                      <Pressable
                        key={o.id}
                        disabled={!on || locked}
                        onPress={() => pickTopic(o.id)}
                        style={[styles.topicCell, !on && styles.topicCellOff]}
                        accessibilityRole="button"
                        accessibilityState={{ disabled: !on || locked }}
                        accessibilityLabel={
                          on ? `Draft ${o.label}` : `${o.label} — they don’t accept this`
                        }
                      >
                        <View
                          style={[styles.topicIcon, on ? styles.topicIconOn : styles.topicIconOff]}
                        >
                          <Ionicons
                            name={o.icon as keyof typeof Ionicons.glyphMap}
                            size={15}
                            color={on ? Colors.accent : Colors.textMuted}
                          />
                        </View>
                        <Text
                          style={[styles.topicLabel, !on && styles.topicLabelOff]}
                          numberOfLines={2}
                        >
                          {o.label}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>

                <View style={styles.blockBanner}>
                  <Ionicons name="shield-checkmark" size={14} color={Colors.accent} />
                  <Text style={styles.blockBannerTxt}>
                    Every message is checked against the receiver’s topics before it sends
                  </Text>
                </View>
              </>
            ) : null}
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
              <View style={styles.emptyWrap}>
                <Ionicons name="pulse-outline" size={22} color={Colors.accent} />
                <Text style={styles.empty}>
                  {peer?.firstName
                    ? `Start a Pulse with ${peer.firstName}. Stay on what they accept — no cold pitches.`
                    : 'Start a Pulse. Stay on what they accept — no cold pitches.'}
                </Text>
              </View>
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
                    <Text style={[styles.bubbleTxt, m.fromMe && styles.bubbleTxtMine]}>{m.body}</Text>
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
            {gate ? (
              <View style={styles.gateBox}>
                <Text style={styles.gateLabel}>Not sent</Text>
                <Text style={styles.gate}>{gate}</Text>
                {showReport ? (
                  <View style={styles.reportRow}>
                    <Pressable
                      onPress={() => void reportMistake()}
                      disabled={busy}
                      hitSlop={6}
                      accessibilityRole="button"
                      accessibilityLabel="Report as a mistake"
                      style={({ pressed }) => [
                        styles.reportBtn,
                        pressed && styles.reportBtnPressed,
                        busy && styles.reportBtnBusy,
                      ]}
                    >
                      <Text style={styles.reportBtnTxt}>Report as a mistake</Text>
                    </Pressable>
                  </View>
                ) : reported ? (
                  <Text style={styles.reportDone}>Thanks — we’ll take a look</Text>
                ) : null}
              </View>
            ) : null}
            {closed ? (
              <Text style={styles.wait}>Chat closed. Open a new Pulse to continue.</Text>
            ) : thread?.relationshipEnded ? (
              <Text style={styles.wait}>Pulse isn’t available anymore</Text>
            ) : thread?.waitingOnThem ? (
              <Text style={styles.wait}>Waiting for {peer?.firstName || 'them'} to reply</Text>
            ) : thread?.status === 'expired' ? (
              <Text style={styles.wait}>Ended after 5 days inactive</Text>
            ) : !locked && openTopics.length === 0 ? (
              <Text style={styles.wait}>
                {peer?.firstName || 'They'} hasn’t left any topics open in this Pulse
              </Text>
            ) : null}

            {!locked && openTopics.length > 0 ? (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.quickRow}
                keyboardShouldPersistTaps="handled"
              >
                {openTopics.map((o) => (
                  <Pressable key={o.id} onPress={() => pickTopic(o.id)} style={styles.quickChip}>
                    <Ionicons
                      name={o.icon as keyof typeof Ionicons.glyphMap}
                      size={13}
                      color={Colors.accent}
                    />
                    <Text style={styles.quickChipTxt}>{o.chip}</Text>
                  </Pressable>
                ))}
              </ScrollView>
            ) : null}

            {spell ? (
              <View style={styles.spellBox}>
                <Text style={styles.spellLabel}>Did you mean</Text>
                <Pressable
                  onPress={() => setSpellChoice('fixed')}
                  style={[styles.spellOption, spellChoice === 'fixed' && styles.spellOptionOn]}
                  accessibilityRole="button"
                  accessibilityState={{ selected: spellChoice === 'fixed' }}
                >
                  <Text style={styles.spellOptionLabel}>Suggested</Text>
                  <Text style={styles.spellPreview}>
                    {spellHighlightRuns(spell.corrected, spell.edits).map((run, idx) => (
                      <Text
                        key={`f-${idx}`}
                        style={run.fixed ? styles.spellFixed : undefined}
                      >
                        {run.text}
                      </Text>
                    ))}
                  </Text>
                </Pressable>
                <Pressable
                  onPress={() => setSpellChoice('original')}
                  style={[styles.spellOption, spellChoice === 'original' && styles.spellOptionOn]}
                  accessibilityRole="button"
                  accessibilityState={{ selected: spellChoice === 'original' }}
                >
                  <Text style={styles.spellOptionLabel}>As written</Text>
                  <Text style={styles.spellPreview}>{spell.original}</Text>
                </Pressable>
                <View style={styles.spellActions}>
                  <Pressable
                    onPress={() => {
                      setDraft(chosenSpellText().slice(0, MAX));
                      clearSpell();
                    }}
                    disabled={busy}
                    style={styles.spellEdit}
                    accessibilityRole="button"
                  >
                    <Text style={styles.spellEditTxt}>Edit</Text>
                  </Pressable>
                  <Pressable
                    onPress={() => void send()}
                    disabled={busy}
                    style={({ pressed }) => [
                      styles.spellSend,
                      pressed && { opacity: 0.88 },
                      busy && { opacity: 0.6 },
                    ]}
                    accessibilityRole="button"
                  >
                    <Text style={styles.spellSendTxt}>{busy ? 'Sending…' : 'Send'}</Text>
                  </Pressable>
                </View>
              </View>
            ) : (
              <View style={styles.row}>
                <TextInput
                  value={draft}
                  onChangeText={(t) => {
                    setDraft(t.slice(0, MAX));
                    if (gate) clearGate();
                    if (spell) clearSpell();
                  }}
                  placeholder={
                    thread?.relationshipEnded
                      ? 'Pulse isn’t available'
                      : closed
                        ? 'Chat closed'
                        : thread?.waitingOnThem
                          ? 'Waiting on them'
                          : openTopics.length === 0
                            ? 'No open topics to write on'
                            : locked
                              ? 'Can’t send right now'
                              : 'Write a Pulse…'
                  }
                  placeholderTextColor={Colors.textMuted}
                  style={styles.input}
                  multiline
                  maxLength={MAX}
                  editable={!locked && !busy}
                  onFocus={() => {
                    if (prefsOpen) setPrefsOpen(false);
                    setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 120);
                  }}
                />
                <Pressable
                  onPress={() => void send()}
                  disabled={locked || busy || !draft.trim()}
                  style={[styles.send, (!draft.trim() || locked || busy) && styles.sendOff]}
                >
                  <Ionicons name="arrow-up" size={18} color={Colors.bg} />
                </Pressable>
              </View>
            )}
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
  loading: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 28,
    gap: 12,
  },
  openError: {
    color: Colors.textSecondary,
    fontSize: 15,
    lineHeight: 22,
    textAlign: 'center',
    marginBottom: 4,
  },
  retryBtn: {
    marginTop: 4,
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: Radii.full,
    backgroundColor: Colors.accent,
  },
  retryTxt: { color: Colors.bg, fontFamily: Fonts.sansBold, fontSize: 14 },
  backLink: { color: Colors.textMuted, fontSize: 13, marginTop: 4 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
    paddingVertical: 6,
    gap: 4,
  },
  headerIconBtn: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'transparent',
    borderWidth: 0,
  },
  headerIconSpacer: { width: 40, height: 40 },
  head: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minWidth: 0,
  },
  avatarRing: {
    borderRadius: 20,
    borderWidth: 1.5,
    borderColor: 'rgba(214,180,119,0.55)',
    padding: 1,
  },
  headCopy: { flexShrink: 1, gap: 1 },
  headName: { color: Colors.text, fontSize: 16, fontFamily: Fonts.sansSemi },
  headSub: { color: Colors.textMuted, fontSize: 12, fontFamily: Fonts.sans },
  notesCard: {
    marginHorizontal: Spacing.lg,
    marginTop: 8,
    marginBottom: 4,
    padding: 14,
    borderRadius: Radii.lg,
    backgroundColor: Colors.bgCard,
    borderWidth: 1,
    borderColor: 'rgba(214,180,119,0.22)',
    gap: 12,
  },
  notesCardHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  pulseMark: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Colors.accentSoft,
    borderWidth: 1,
    borderColor: 'rgba(214,180,119,0.35)',
  },
  notesCardHeadCopy: { flex: 1, gap: 2, minWidth: 0 },
  notesCardTitle: {
    color: Colors.text,
    fontFamily: Fonts.sansSemi,
    fontSize: 16,
    letterSpacing: -0.2,
  },
  notesCardSummary: {
    color: Colors.textMuted,
    fontSize: 12,
    lineHeight: 16,
    fontFamily: Fonts.sans,
  },
  sectionLabel: {
    color: Colors.textMuted,
    fontSize: 11,
    fontFamily: Fonts.sansSemi,
    letterSpacing: 0.6,
    textTransform: 'uppercase',
    marginTop: 2,
  },
  sectionHint: {
    color: Colors.textMuted,
    fontSize: 12,
    lineHeight: 16,
    marginTop: -6,
  },
  myTopicList: { gap: 8 },
  myTopicRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minHeight: 40,
  },
  topicGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  topicCell: {
    width: '47%',
    flexGrow: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minHeight: 36,
  },
  topicCellOff: { opacity: 0.42 },
  topicIcon: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  topicIconOn: {
    backgroundColor: Colors.accentSoft,
    borderWidth: 1,
    borderColor: 'rgba(214,180,119,0.35)',
  },
  topicIconOff: {
    backgroundColor: Colors.bgElevated,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  topicLabel: {
    flex: 1,
    color: Colors.text,
    fontSize: 13,
    lineHeight: 17,
    fontFamily: Fonts.sansMedium,
  },
  topicLabelOff: {
    color: Colors.textMuted,
    textDecorationLine: 'line-through',
    textDecorationColor: 'rgba(143,133,120,0.55)',
  },
  blockBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    alignSelf: 'flex-start',
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: Radii.full,
    backgroundColor: Colors.accentSoft,
    borderWidth: 1,
    borderColor: 'rgba(214,180,119,0.28)',
  },
  blockBannerTxt: {
    color: Colors.textSecondary,
    fontSize: 12,
    fontFamily: Fonts.sansMedium,
  },
  bubbles: {
    paddingHorizontal: Spacing.lg,
    paddingTop: 16,
    paddingBottom: 20,
    gap: 10,
    flexGrow: 1,
  },
  emptyWrap: {
    alignItems: 'flex-start',
    gap: 10,
    paddingTop: 8,
    paddingRight: 12,
  },
  empty: {
    color: Colors.textMuted,
    fontSize: 14,
    lineHeight: 20,
    fontFamily: Fonts.sans,
  },
  bubbleRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 8, maxWidth: '88%' },
  bubbleRowMine: { alignSelf: 'flex-end', maxWidth: '82%' },
  bubble: {
    borderRadius: 18,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  mine: {
    backgroundColor: Colors.accent,
    borderBottomRightRadius: 6,
  },
  theirs: {
    backgroundColor: Colors.bgCard,
    borderWidth: 1,
    borderColor: Colors.border,
    borderBottomLeftRadius: 6,
  },
  bubbleTxt: { color: Colors.text, fontSize: 16, lineHeight: 22, fontFamily: Fonts.sans },
  bubbleTxtMine: { color: Colors.bg, fontFamily: Fonts.sansMedium },
  composer: {
    paddingHorizontal: Spacing.lg,
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: Colors.border,
    backgroundColor: Colors.bg,
    gap: 8,
  },
  gateBox: {
    gap: 8,
    paddingVertical: 12,
    paddingHorizontal: 12,
    borderLeftWidth: 2,
    borderLeftColor: 'rgba(214,180,119,0.55)',
    backgroundColor: 'rgba(214,180,119,0.06)',
  },
  gateLabel: {
    color: Colors.accent,
    fontSize: 10,
    letterSpacing: 1.1,
    textTransform: 'uppercase',
    fontFamily: Fonts.sansSemi,
  },
  gate: {
    color: Colors.textSecondary,
    fontSize: 13,
    lineHeight: 19,
    fontFamily: Fonts.sans,
  },
  reportRow: { gap: 6, marginTop: 2 },
  reportBtn: {
    alignSelf: 'flex-start',
    paddingVertical: 8,
    paddingHorizontal: 0,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(214,180,119,0.55)',
  },
  reportBtnPressed: { opacity: 0.7 },
  reportBtnBusy: { opacity: 0.4 },
  reportBtnTxt: {
    color: Colors.accent,
    fontSize: 13,
    fontFamily: Fonts.sansSemi,
  },
  reportDone: {
    color: Colors.success,
    fontSize: 12,
    fontFamily: Fonts.sansMedium,
  },
  spellBox: {
    borderWidth: 1,
    borderColor: 'rgba(214,180,119,0.28)',
    backgroundColor: 'rgba(214,180,119,0.06)',
    borderRadius: Radii.lg,
    padding: 12,
    gap: 8,
    marginBottom: 4,
  },
  spellLabel: {
    color: Colors.accent,
    fontFamily: Fonts.sansSemi,
    fontSize: 11,
    letterSpacing: 0.5,
    textTransform: 'uppercase',
  },
  spellOption: {
    borderWidth: 1,
    borderColor: 'rgba(244,240,232,0.1)',
    borderRadius: Radii.md,
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 4,
  },
  spellOptionOn: {
    borderColor: 'rgba(214,180,119,0.55)',
    backgroundColor: 'rgba(214,180,119,0.1)',
  },
  spellOptionLabel: {
    color: Colors.textMuted,
    fontSize: 11,
    fontFamily: Fonts.sansMedium,
  },
  spellPreview: {
    color: Colors.text,
    fontSize: 15,
    lineHeight: 21,
    fontFamily: Fonts.sans,
  },
  spellFixed: {
    color: Colors.accent,
    textDecorationLine: 'underline',
    fontFamily: Fonts.sansSemi,
  },
  spellActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 4,
  },
  spellEdit: {
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: Radii.full,
    borderWidth: 1,
    borderColor: 'rgba(244,240,232,0.14)',
  },
  spellEditTxt: {
    color: Colors.textSecondary,
    fontFamily: Fonts.sansSemi,
    fontSize: 13,
  },
  spellSend: {
    flex: 1,
    backgroundColor: Colors.accent,
    borderRadius: Radii.full,
    paddingVertical: 12,
    alignItems: 'center',
  },
  spellSendTxt: {
    color: Colors.bg,
    fontFamily: Fonts.sansBold,
    fontSize: 14,
  },
  wait: { color: Colors.textMuted, fontSize: 13 },
  quickRow: { gap: 8, paddingBottom: 2 },
  quickChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: Radii.full,
    backgroundColor: Colors.bgElevated,
    borderWidth: 1,
    borderColor: Colors.borderStrong,
  },
  quickChipTxt: {
    color: Colors.textSecondary,
    fontSize: 12,
    fontFamily: Fonts.sansMedium,
  },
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
    backgroundColor: Colors.bgElevated,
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
  count: { color: Colors.textMuted, fontSize: 11, textAlign: 'right' },
});
