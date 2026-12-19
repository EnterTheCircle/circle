import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Animated,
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
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Avatar, BackArrow } from '@/components/ui';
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
  hasOpenFloor,
  OPEN_FLOOR_HINT,
  OPEN_FLOOR_LABEL,
  OPEN_TO_OPTIONS,
  parseOpenTo,
  promptForChip,
  type OpenToChip,
} from '@/lib/openTo';
import { isDirectCircle } from '@/lib/introGate';
import { introNoteLines, quoteIntroNote } from '@/lib/introNote';
import { clientPulseSafety } from '@/lib/pulseSafety';

const MAX = 300;
/** Matches server NOTE_STREAK: how many Pulses you can send before waiting. */
const STREAK_MAX = 2;
const THIN_OPENER =
  /^(hey|hi|hello|howdy|yo)([,.!]|\s+(there|friend))?[!.?\s]*$/i;
const THIN_CHECKIN =
  /^(h+|hey|hi|hello|howdy)\b[\s,.!]*\b(how are you|how'?s it going|how have you been)\b[.?!]*$/i;
const localOpenToKey = (threadId: string) => `circle.pulse.myOpenTo.${threadId}`;

/** Compact sliding toggle — squash thumb while traveling. */
function TopicSwitch({
  value,
  disabled,
  onValueChange,
  label,
}: {
  value: boolean;
  disabled?: boolean;
  onValueChange: (next: boolean) => void;
  label: string;
}) {
  const [travel] = React.useState(() => new Animated.Value(value ? 1 : 0));
  const [squash] = React.useState(() => new Animated.Value(1));

  React.useEffect(() => {
    Animated.parallel([
      Animated.spring(travel, {
        toValue: value ? 1 : 0,
        friction: 7,
        tension: 140,
        useNativeDriver: false,
      }),
      Animated.sequence([
        Animated.timing(squash, {
          toValue: 1.2,
          duration: 80,
          useNativeDriver: false,
        }),
        Animated.spring(squash, {
          toValue: 0.88,
          friction: 5,
          tension: 220,
          useNativeDriver: false,
        }),
        Animated.spring(squash, {
          toValue: 1,
          friction: 6,
          tension: 180,
          useNativeDriver: false,
        }),
      ]),
    ]).start();
  }, [value, travel, squash]);

  const thumbX = travel.interpolate({ inputRange: [0, 1], outputRange: [2, 20] });
  const scaleY = squash.interpolate({
    inputRange: [0.85, 1, 1.25],
    outputRange: [1.12, 1, 0.86],
  });

  return (
    <Pressable
      onPress={() => {
        if (!disabled) onValueChange(!value);
      }}
      disabled={disabled}
      hitSlop={6}
      accessibilityRole="switch"
      accessibilityState={{ checked: value, disabled: !!disabled }}
      accessibilityLabel={label}
      style={[
        styles.topicSwitch,
        value ? styles.topicSwitchOn : styles.topicSwitchOff,
        disabled && styles.topicSwitchDisabled,
      ]}
    >
      <Ionicons
        name="checkmark"
        size={11}
        color={value ? Colors.bg : 'transparent'}
        style={styles.topicSwitchCheck}
      />
      <Ionicons
        name="close"
        size={11}
        color={!value ? Colors.textMuted : 'transparent'}
        style={styles.topicSwitchCross}
      />
      <Animated.View
        style={[
          styles.topicSwitchThumb,
          value && styles.topicSwitchThumbOn,
          { transform: [{ translateX: thumbX }, { scaleX: squash }, { scaleY }] },
        ]}
      />
    </Pressable>
  );
}

export default function NoteScreen() {
  const { id, peerId, introId, linkCode } = useLocalSearchParams<{
    id: string;
    peerId?: string;
    introId?: string;
    linkCode?: string;
  }>();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const scrollRef = useRef<{ scrollToEnd: (opts?: { animated?: boolean }) => void } | null>(null);
  const { showToast, refreshNotes, refreshNotifications, refreshIntros, intros } = useApp();
  const [thread, setThread] = useState<NoteThreadDto | null>(null);
  const [openError, setOpenError] = useState('');
  const [draft, setDraft] = useState('');
  const [gate, setGate] = useState('');
  const [gateCode, setGateCode] = useState('');
  const [gateBody, setGateBody] = useState('');
  const [reported, setReported] = useState(false);
  /** One "Edit and resend" per blocked note; resets after a send goes through. */
  const [rewriteUsed, setRewriteUsed] = useState(false);
  const inputRef = useRef<React.ElementRef<typeof TextInput> | null>(null);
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
    // Don't clobber an in-flight topic toggle (quiet poll or focus reload).
    if (prefsBusyRef.current) return;
    const token = await getApiToken();
    if (!token) {
      if (!opts?.quiet) setOpenError('Sign in again to open Pulse.');
      setLoading(false);
      return;
    }
    if (id && id !== 'new') {
      if (String(id).startsWith('intro_')) {
        const intro =
          intros.find((i) => i.id === id) ||
          (await api.intros(token).then((listed) =>
            listed.ok ? (listed.intros || []).find((i) => i.id === id) : undefined
          ));
        const peer =
          intro?.viewerRole === 'target' ? intro.fromId : intro?.toId || intro?.fromId;
        if (peer) {
          router.replace({
            pathname: '/pulse/[id]',
            params: { id: 'new', peerId: peer, introId: id },
          });
          return;
        }
        router.replace('/(tabs)/introductions');
        return;
      }
      const res = await api.note(token, id);
      if (res.ok) {
        if (!(opts?.quiet && prefsBusyRef.current)) {
          let next = res.thread;
          try {
            const local = await AsyncStorage.getItem(localOpenToKey(res.thread.id));
            if (local?.trim()) next = { ...res.thread, myOpenTo: local };
          } catch {
            /* keep server thread */
          }
          setThread(next);
          setOpenError('');
        }
      } else if (!opts?.quiet) {
        const msg = /not found|404|cannot/i.test(res.error)
          ? 'This Pulse isn’t available. Open Intros to continue.'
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
    const res = await api.openNote(token, { peerId, introId, linkCode });
    if (!res.ok) {
      // Live API still refuses reopen on a closed intro Pulse. Show the thread.
      if (res.code === 'closed' || /closed/i.test(res.error)) {
        const listed = await api.notes(token);
        const existing = listed.ok
          ? (listed.threads || []).find((t) => t.peer?.id === peerId)
          : undefined;
        if (existing?.id) {
          router.replace({ pathname: '/pulse/[id]', params: { id: existing.id } });
          return;
        }
      }
      if (!opts?.quiet) {
        const msg = /not found|404|cannot/i.test(res.error)
          ? 'This Pulse isn’t available. Open Intros to continue.'
          : res.error;
        setOpenError(msg);
        showToast(msg);
      }
      setLoading(false);
      return;
    }
    let next = res.thread;
    try {
      const local = await AsyncStorage.getItem(localOpenToKey(res.thread.id));
      if (local?.trim()) next = { ...res.thread, myOpenTo: local };
    } catch {
      /* keep server thread */
    }
    setThread(next);
    setOpenError('');
    setLoading(false);
    // Keep linkCode briefly so a remount before the thread id sticks still has the stranger path.
    router.replace({
      pathname: '/pulse/[id]',
      params: {
        id: res.thread.id,
        ...(linkCode ? { linkCode: String(linkCode) } : {}),
        ...(peerId ? { peerId: String(peerId) } : {}),
      },
    });
  }, [id, introId, intros, linkCode, peerId, router, showToast]);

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

  useEffect(() => {
    if (thread?.introId || introId) void refreshIntros();
  }, [introId, refreshIntros, thread?.introId]);

  const introNotes = useMemo(() => {
    const idForIntro = thread?.introId || introId;
    const intro = idForIntro ? intros.find((i) => i.id === idForIntro) : undefined;
    if (intro) {
      return introNoteLines(intro, intro.type === 'sent' ? 'sent' : 'received');
    }
    const topic = (thread?.topic || '').trim();
    return topic ? [{ label: 'Intro', text: topic }] : [];
  }, [introId, intros, thread?.introId, thread?.topic]);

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

  const thinNudgeRef = useRef<string | null>(null);

  const deliver = async (text: string) => {
    if (!thread || busy) return;
    const body = text.trim();
    if (!body) return;
    const safe = clientPulseSafety(body);
    if (!safe.ok) {
      hapticWarning();
      setGate(safe.error);
      setGateCode(/attach/i.test(safe.error) ? 'attachment' : 'profanity');
      setGateBody(body);
      setReported(false);
      setDraft(body);
      return;
    }
    const streakUsed = thread.waitingOnThem ? STREAK_MAX : thread.consecutive || 0;
    const streakLeft = Math.max(0, STREAK_MAX - streakUsed);
    if (
      streakLeft === STREAK_MAX &&
      thinNudgeRef.current !== thread.id &&
      (THIN_OPENER.test(body) || THIN_CHECKIN.test(body))
    ) {
      thinNudgeRef.current = thread.id;
      showToast('You get 2 sends. Say why you are reaching out too.');
    }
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
        if (res.code === 'closed') {
          setDraft(body);
          showToast('This Pulse was closed');
          void load({ quiet: true });
          return;
        }
        setGate(res.error);
        setGateCode(res.code || '');
        setGateBody(body);
        setReported(false);
        setDraft(body);
        const toastMsg =
          res.code === 'waiting'
            ? 'Waiting on their reply'
            : res.code === 'spam'
              ? 'Not sent. Looks like spam'
              : res.code === 'off_topic' || res.code === 'pitch'
                ? 'Not sent. Outside their topics'
                : res.code === 'link_reset' || res.code === 'link_spent'
                  ? res.error || 'That Pulse link is full. Ask them for a new one.'
                : res.error || 'Not delivered';
        showToast(toastMsg, {
          tone:
            res.code === 'waiting'
              ? 'warm'
              : res.code === 'link_reset' ||
                  res.code === 'link_spent' ||
                  res.code === 'off_topic' ||
                  res.code === 'pitch' ||
                  res.code === 'spam' ||
                  res.code === 'no_access'
                ? 'error'
                : 'default',
        });
        return;
      }
      hapticSuccess();
      setDraft('');
      setRewriteUsed(false);
      setThread(res.thread);
      void refreshNotes();
      void refreshNotifications();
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
      showToast('Thanks, we’ll take a look');
    } finally {
      setBusy(false);
    }
  };

  const livePeer = thread?.peer?.id ? getPerson(thread.peer.id) : undefined;
  const directPeer = isDirectCircle(livePeer);

  const closeChat = () => {
    if (!thread || thread.status === 'closed' || busy) return;
    const name = thread.peer?.firstName || 'them';
    Alert.alert(
      'Close chat?',
      directPeer
        ? `This Pulse with ${name} will end. You can Message them again anytime from Circle.`
        : `This Pulse with ${name} will end and the conversation will be removed.`,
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
                      ? 'Couldn’t close the chat. Try again soon.'
                      : res.error
                  );
                  return;
                }
                hapticSuccess();
                if (res.thread) setThread(res.thread);
                void refreshNotes();
                showToast(res.destroyed ? 'Pulse closed and removed' : 'Chat closed');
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
  const peer = thread?.peer;
  const peerPhoto =
    (hasRealPhoto(livePeer?.photo) ? livePeer?.photo : '') ||
    (hasRealPhoto(peer?.photo) ? peer?.photo : '');
  const closed = thread?.status === 'closed';
  const theirChips = parseOpenTo(thread?.openTo);
  const myChips = parseOpenTo(thread?.myOpenTo);
  const myOpenFloor = hasOpenFloor(thread?.myOpenTo);
  const theirOpenFloor = hasOpenFloor(thread?.openTo);
  const openTopics = useMemo(
    () => OPEN_TO_OPTIONS.filter((o) => theirChips.includes(o.id)),
    [theirChips]
  );
  const locked =
    !!thread &&
    (!thread.canSend || closed || (!theirOpenFloor && openTopics.length === 0));
  const streakUsed = thread?.waitingOnThem ? STREAK_MAX : thread?.consecutive || 0;
  const streakLeft = Math.max(0, STREAK_MAX - streakUsed);
  const streakHint =
    !thread || locked || closed || thread.waitingOnThem || thread.relationshipEnded
      ? null
      : streakLeft === 2
        ? '2 messages before they reply. Lead with why you are here.'
        : streakLeft === 1
          ? '1 left. Make the most of it.'
          : null;
  const title = peer?.firstName || 'Pulse';
  const openSummary = useMemo(() => {
    const you = myOpenFloor
      ? 'You · Open floor'
      : myChips.length
        ? `You · ${myChips.map((id) => OPEN_TO_OPTIONS.find((o) => o.id === id)?.short || id).join(' · ')}`
        : 'You · none';
    const them = theirOpenFloor
      ? 'They · Open floor'
      : theirChips.length
        ? `They · ${theirChips.map((id) => OPEN_TO_OPTIONS.find((o) => o.id === id)?.short || id).join(' · ')}`
        : 'They · none';
    return `${you}  ·  ${them}`;
  }, [myChips, theirChips, myOpenFloor, theirOpenFloor]);

  const pickTopic = (id: string) => {
    if (locked) return;
    if (!theirOpenFloor && !theirChips.includes(id as OpenToChip)) {
      showToast(`They’re not open to that here`);
      return;
    }
    hapticLight();
    setDraft(promptForChip(id));
    clearGate();
    setPrefsOpen(false);
  };

  const saveMyOpenTo = async (openTo: string) => {
    if (!thread || prefsBusyRef.current || closed || thread.relationshipEnded) return;
    const prev = thread;
    const prevOpen = prev.myOpenTo || '';
    // Normalize once so client/server round-trips match.
    const normalized = formatOpenTo(parseOpenTo(openTo), { openFloor: hasOpenFloor(openTo) });
    prefsBusyRef.current = true;
    setPrefsBusy(true);
    // Optimistic — persist locally first so polls can't snap the toggle back.
    setThread({ ...thread, myOpenTo: normalized });
    try {
      await AsyncStorage.setItem(localOpenToKey(thread.id), normalized);
    } catch {
      /* continue */
    }
    try {
      const token = await getApiToken();
      if (!token) {
        setThread(prev);
        try {
          await AsyncStorage.setItem(localOpenToKey(thread.id), prevOpen);
        } catch {
          /* ignore */
        }
        showToast('Sign in again');
        return;
      }
      const res = await api.updateNoteOpenTo(token, thread.id, normalized);
      if (!res.ok) {
        const routeMissing =
          res.code === 'not_found' || /cannot (put|post|reach)|404/i.test(res.error || '');
        // Older API without this route — keep the local choice so toggles stick.
        if (routeMissing) return;
        setThread(prev);
        try {
          await AsyncStorage.setItem(localOpenToKey(thread.id), prevOpen);
        } catch {
          /* ignore */
        }
        showToast(res.error || 'Couldn’t update topics');
        return;
      }
      // Prefer our normalized string if the server echo is empty or incomplete.
      const serverOpen = String(res.thread.myOpenTo || '').trim();
      const serverChips = serverOpen ? parseOpenTo(serverOpen) : [];
      const wantChips = parseOpenTo(normalized);
      const serverOk =
        !!serverOpen &&
        wantChips.every((c) => serverChips.includes(c)) &&
        hasOpenFloor(serverOpen) === hasOpenFloor(normalized);
      const confirmedOpen = serverOk ? formatOpenTo(serverChips, { openFloor: hasOpenFloor(serverOpen) }) : normalized;
      const confirmed = {
        ...res.thread,
        myOpenTo: confirmedOpen,
      };
      setThread(confirmed);
      try {
        await AsyncStorage.setItem(localOpenToKey(thread.id), confirmedOpen);
      } catch {
        /* ignore */
      }
      // Mirror to profile so new Pulses inherit the same receive topics.
      try {
        await api.updateProfile(token, {
          openTo: formatOpenTo(parseOpenTo(confirmedOpen), {
            openFloor: hasOpenFloor(confirmedOpen),
          }),
        });
      } catch {
        /* best-effort */
      }
      void refreshNotes();
    } finally {
      prefsBusyRef.current = false;
      setPrefsBusy(false);
    }
  };

  const setMyOpenFloor = async (on: boolean) => {
    if (!thread || prefsBusyRef.current || closed || thread.relationshipEnded) return;
    if (on === myOpenFloor) return;
    hapticLight();
    const topics = myChips.length ? myChips : (['Catch-up', 'Work', 'Job-referral'] as OpenToChip[]);
    await saveMyOpenTo(formatOpenTo(topics, { openFloor: on }));
  };

  const setMyTopic = async (id: OpenToChip, on: boolean) => {
    if (!thread || closed || thread.relationshipEnded || myOpenFloor) return;
    if (prefsBusyRef.current) {
      showToast('One moment…', { tone: 'warm' });
      return;
    }
    const already = myChips.includes(id);
    if (on === already) return;
    const next = on ? [...myChips, id] : myChips.filter((c) => c !== id);
    if (!next.length) {
      showToast('Keep at least one topic on');
      return;
    }
    hapticLight();
    await saveMyOpenTo(formatOpenTo(next, { openFloor: false }));
  };

  const showReport =
    !!gate &&
    !!gateBody &&
    !reported &&
    gateCode !== 'waiting' &&
    gateCode !== 'empty' &&
    gateCode !== 'too_long';

  const showResend =
    !!gate && !rewriteUsed && (gateCode === 'off_topic' || gateCode === 'pitch');

  const editAndResend = () => {
    hapticLight();
    setRewriteUsed(true);
    inputRef.current?.focus();
  };

  const togglePrefs = () => {
    hapticLight();
    setPrefsOpen((v) => !v);
  };

  return (
    <View style={[styles.screen, { paddingTop: insets.top }]}>
      <Stack.Screen options={{ headerShown: false, headerBackVisible: false }} />

      <View style={styles.header}>
        <BackArrow onPress={() => router.back()} />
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
              {!thread
                ? 'Pulse on Circle'
                : theirOpenFloor
                  ? 'Open floor · anything goes'
                  : openTopics.length
                    ? `Open to ${[
                        ...openTopics.map((o) => o.short),
                        ...(thread.peerTopics || []).map((t) => t.label),
                      ].join(' · ')}`
                    : 'Pulse on Circle'}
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
          <Pressable
            onPress={() => router.replace('/(tabs)/introductions')}
            hitSlop={10}
            accessibilityRole="button"
          >
            <Text style={styles.backLink}>Open Intros</Text>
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
                  <Text style={styles.notesCardSummary} numberOfLines={1}>
                    {openSummary}
                  </Text>
                ) : null}
              </View>
              <Ionicons
                name={prefsOpen ? 'chevron-up' : 'chevron-down'}
                size={18}
                color={Colors.textMuted}
              />
            </Pressable>

            {prefsOpen ? (
              <>
                <View
                  style={[
                    styles.openFloorRow,
                    myOpenFloor && styles.openFloorRowOn,
                    (prefsBusy || closed || !!thread?.relationshipEnded) &&
                      styles.compactRowBusy,
                  ]}
                >
                  <View style={styles.openFloorCopy}>
                    <View style={styles.openFloorTitleRow}>
                      <Ionicons name="infinite-outline" size={15} color={Colors.accent} />
                      <Text style={styles.openFloorTitle}>{OPEN_FLOOR_LABEL}</Text>
                    </View>
                    <Text style={styles.openFloorHint}>{OPEN_FLOOR_HINT}</Text>
                  </View>
                  <TopicSwitch
                    value={myOpenFloor}
                    disabled={prefsBusy || closed || !!thread?.relationshipEnded}
                    label={OPEN_FLOOR_LABEL}
                    onValueChange={(v) => void setMyOpenFloor(v)}
                  />
                </View>

                <Text style={styles.sectionLabel}>
                  You receive
                  {myOpenFloor ? (
                    <Text style={styles.sectionLabelMuted}> · all on while Open floor</Text>
                  ) : null}
                </Text>
                <View style={styles.compactList}>
                  {OPEN_TO_OPTIONS.map((o) => {
                    const on = myOpenFloor || myChips.includes(o.id);
                    const disabled =
                      myOpenFloor || prefsBusy || closed || !!thread?.relationshipEnded;
                    return (
                      <View
                        key={o.id}
                        style={[styles.compactRow, disabled && styles.compactRowBusy]}
                      >
                        <Ionicons
                          name={o.icon as keyof typeof Ionicons.glyphMap}
                          size={14}
                          color={on ? Colors.accent : Colors.textMuted}
                        />
                        <Text
                          style={[styles.compactLabel, !on && styles.compactLabelOff]}
                          numberOfLines={1}
                        >
                          {o.short}
                        </Text>
                        <TopicSwitch
                          value={on}
                          disabled={disabled}
                          label={o.short}
                          onValueChange={(v) => void setMyTopic(o.id, v)}
                        />
                      </View>
                    );
                  })}
                </View>

                <Text style={styles.sectionLabel}>
                  {peer?.firstName ? `${peer.firstName} accepts` : 'They accept'}
                </Text>
                {theirOpenFloor ? (
                  <View style={styles.theirOpenFloor}>
                    <Ionicons name="infinite-outline" size={14} color={Colors.accent} />
                    <Text style={styles.theirOpenFloorTxt}>
                      Open floor. Write about anything
                    </Text>
                  </View>
                ) : (
                  <View style={styles.theirChips}>
                    {OPEN_TO_OPTIONS.map((o) => {
                      const on = theirChips.includes(o.id);
                      return (
                        <Pressable
                          key={o.id}
                          disabled={!on || locked}
                          onPress={() => pickTopic(o.id)}
                          style={[styles.theirChip, !on && styles.theirChipOff]}
                          accessibilityRole="button"
                          accessibilityState={{ disabled: !on || locked }}
                          accessibilityLabel={
                            on ? `Draft ${o.short}` : `${o.short}, not accepted`
                          }
                        >
                          <Text
                            style={[styles.theirChipTxt, !on && styles.theirChipTxtOff]}
                            numberOfLines={1}
                          >
                            {o.short}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                )}
                {!theirOpenFloor && (thread?.peerTopics || []).length ? (
                  <View style={styles.peerTopics}>
                    {(thread?.peerTopics || []).map((t) => (
                      <View key={t.id} style={styles.peerTopic}>
                        <Text style={styles.peerTopicLabel}>Open to: {t.label}</Text>
                        <Text style={styles.peerTopicDef}>{t.definition}</Text>
                        {t.inScope.length ? (
                          <Text style={styles.peerTopicList}>
                            <Text style={styles.peerTopicListHead}>Good notes · </Text>
                            {t.inScope.join(' · ')}
                          </Text>
                        ) : null}
                        {t.outOfScope.length ? (
                          <Text style={styles.peerTopicList}>
                            <Text style={styles.peerTopicListHead}>Not for · </Text>
                            {t.outOfScope.join(' · ')}
                          </Text>
                        ) : null}
                      </View>
                    ))}
                  </View>
                ) : null}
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
            {introNotes.length ? (
              <View style={styles.introNotes}>
                <Text style={styles.introNotesLabel}>From the intro</Text>
                {introNotes.map((n) => (
                  <Text key={`${n.label}-${n.text}`} style={styles.introNoteLine}>
                    <Text style={styles.introNoteWho}>{n.label} · </Text>
                    {quoteIntroNote(n.text)}
                  </Text>
                ))}
              </View>
            ) : null}
            {(thread?.messages || []).length === 0 ? (
              <View style={styles.emptyWrap}>
                <Ionicons name="pulse-outline" size={22} color={Colors.accent} />
                <Text style={styles.empty}>
                  {theirOpenFloor
                    ? peer?.firstName
                      ? `${peer.firstName} is open to anything. One Pulse at a time.`
                      : 'Open to anything. One Pulse at a time.'
                    : peer?.firstName
                      ? `Start a Pulse with ${peer.firstName}. Stay on what they accept.`
                      : 'Start a Pulse. Stay on what they accept.'}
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
                {showResend ? (
                  <Pressable
                    onPress={editAndResend}
                    hitSlop={6}
                    accessibilityRole="button"
                    accessibilityLabel="Edit and resend"
                    style={({ pressed }) => [styles.reportBtn, pressed && styles.reportBtnPressed]}
                  >
                    <Text style={styles.reportBtnTxt}>Edit and resend</Text>
                  </Pressable>
                ) : null}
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
                  <Text style={styles.reportDone}>Thanks, we’ll take a look</Text>
                ) : null}
              </View>
            ) : null}
            {closed ? (
              <View style={styles.closedBox}>
                <Text style={styles.wait}>
                  {directPeer
                    ? 'Chat closed. You can open a new Pulse anytime.'
                    : 'Chat closed. Ask for an introduction to talk again.'}
                </Text>
                {peer?.id && !thread?.relationshipEnded ? (
                  <Pressable
                    onPress={() => {
                      if (directPeer) {
                        router.replace({
                          pathname: '/pulse/[id]',
                          params: { id: 'new', peerId: peer.id },
                        });
                        return;
                      }
                      router.push(`/person/${peer.id}`);
                    }}
                    style={styles.reopenBtn}
                    accessibilityRole="button"
                  >
                    <Text style={styles.reopenBtnTxt}>Open Pulse again</Text>
                  </Pressable>
                ) : null}
              </View>
            ) : thread?.relationshipEnded ? (
              <Text style={styles.wait}>Pulse isn’t available anymore</Text>
            ) : thread?.waitingOnThem ? (
              <Text style={styles.wait}>Waiting for {peer?.firstName || 'them'} to reply</Text>
            ) : thread?.status === 'expired' ? (
              <Text style={styles.wait}>Ended after 5 days inactive</Text>
            ) : !locked && !theirOpenFloor && openTopics.length === 0 ? (
              <Text style={styles.wait}>
                {peer?.firstName || 'They'} hasn’t left any topics open in this Pulse
              </Text>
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
                  ref={inputRef}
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
                          : !theirOpenFloor && openTopics.length === 0
                            ? 'No open topics to write on'
                            : locked
                              ? 'Can’t send right now'
                              : theirOpenFloor
                                ? 'Write anything…'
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
            {streakHint || draft.length > 0 ? (
              <View style={styles.metaRow}>
                {streakHint ? (
                  <Text style={styles.streakHint} numberOfLines={2}>
                    {streakHint}
                  </Text>
                ) : (
                  <View style={{ flex: 1 }} />
                )}
                {draft.length > 0 ? (
                  <Text style={[styles.count, draft.length > MAX - 40 && styles.countWarn]}>
                    {draft.length}/{MAX}
                  </Text>
                ) : null}
              </View>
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
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: Radii.lg,
    backgroundColor: Colors.bgCard,
    borderWidth: 1,
    borderColor: 'rgba(214,180,119,0.22)',
    gap: 8,
  },
  notesCardHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  pulseMark: {
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Colors.accentSoft,
    borderWidth: 1,
    borderColor: 'rgba(214,180,119,0.35)',
  },
  notesCardHeadCopy: { flex: 1, gap: 1, minWidth: 0 },
  notesCardTitle: {
    color: Colors.text,
    fontFamily: Fonts.sansSemi,
    fontSize: 14,
    letterSpacing: -0.2,
  },
  notesCardSummary: {
    color: Colors.textMuted,
    fontSize: 11,
    lineHeight: 14,
    fontFamily: Fonts.sans,
  },
  sectionLabel: {
    color: Colors.textMuted,
    fontSize: 10,
    fontFamily: Fonts.sansSemi,
    letterSpacing: 0.5,
    textTransform: 'uppercase',
    marginTop: 2,
  },
  sectionLabelMuted: {
    color: Colors.textMuted,
    fontSize: 10,
    fontFamily: Fonts.sans,
    letterSpacing: 0,
    textTransform: 'none',
  },
  openFloorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 8,
    paddingHorizontal: 10,
    borderRadius: Radii.md,
    backgroundColor: Colors.bgElevated,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  openFloorRowOn: {
    backgroundColor: Colors.accentSoft,
    borderColor: 'rgba(214,180,119,0.4)',
  },
  openFloorCopy: { flex: 1, gap: 2, minWidth: 0 },
  openFloorTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  openFloorTitle: {
    color: Colors.text,
    fontSize: 13,
    fontFamily: Fonts.sansSemi,
  },
  openFloorHint: {
    color: Colors.textMuted,
    fontSize: 11,
    lineHeight: 14,
    fontFamily: Fonts.sans,
  },
  compactList: { gap: 0 },
  compactRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minHeight: 34,
    paddingVertical: 1,
  },
  compactRowBusy: { opacity: 0.55 },
  compactLabel: {
    flex: 1,
    color: Colors.text,
    fontSize: 13,
    fontFamily: Fonts.sansMedium,
  },
  compactLabelOff: {
    color: Colors.textMuted,
  },
  topicSwitch: {
    width: 44,
    height: 26,
    borderRadius: 13,
    justifyContent: 'center',
  },
  topicSwitchOn: {
    backgroundColor: Colors.accent,
  },
  topicSwitchOff: {
    backgroundColor: Colors.bgElevated,
    borderWidth: 1,
    borderColor: Colors.borderStrong,
  },
  topicSwitchDisabled: { opacity: 0.5 },
  topicSwitchCheck: {
    position: 'absolute',
    left: 6,
    top: 7,
  },
  topicSwitchCross: {
    position: 'absolute',
    right: 6,
    top: 7,
  },
  topicSwitchThumb: {
    position: 'absolute',
    left: 0,
    top: 2,
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: '#f4f3f4',
  },
  topicSwitchThumbOn: {
    backgroundColor: Colors.bg,
  },
  theirOpenFloor: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 8,
    paddingHorizontal: 10,
    borderRadius: Radii.md,
    backgroundColor: Colors.accentSoft,
    borderWidth: 1,
    borderColor: 'rgba(214,180,119,0.35)',
  },
  theirOpenFloorTxt: {
    flex: 1,
    color: Colors.textSecondary,
    fontSize: 12,
    lineHeight: 16,
    fontFamily: Fonts.sansMedium,
  },
  peerTopics: { gap: 8, marginTop: 8 },
  peerTopic: {
    gap: 3,
    padding: 10,
    borderRadius: Radii.sm,
    backgroundColor: Colors.accentSoft,
    borderWidth: 1,
    borderColor: 'rgba(214,180,119,0.22)',
  },
  peerTopicLabel: { color: Colors.accent, fontSize: 13, fontFamily: Fonts.sansSemi },
  peerTopicDef: { color: Colors.text, fontSize: 12, lineHeight: 17, fontFamily: Fonts.sans },
  peerTopicList: { color: Colors.textSecondary, fontSize: 11, lineHeight: 16, fontFamily: Fonts.sans },
  peerTopicListHead: { color: Colors.textMuted, fontFamily: Fonts.sansSemi },
  theirChips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  theirChip: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: Radii.full,
    backgroundColor: Colors.accentSoft,
    borderWidth: 1,
    borderColor: 'rgba(214,180,119,0.32)',
  },
  theirChipOff: {
    backgroundColor: Colors.bgElevated,
    borderColor: Colors.border,
    opacity: 0.45,
  },
  theirChipTxt: {
    color: Colors.textSecondary,
    fontSize: 12,
    fontFamily: Fonts.sansMedium,
  },
  theirChipTxtOff: {
    color: Colors.textMuted,
  },
  bubbles: {
    paddingHorizontal: Spacing.lg,
    paddingTop: 16,
    paddingBottom: 20,
    gap: 10,
    flexGrow: 1,
  },
  introNotes: {
    gap: 4,
    padding: 12,
    borderRadius: Radii.lg,
    backgroundColor: Colors.bgCard,
    borderWidth: 1,
    borderColor: 'rgba(214,180,119,0.22)',
  },
  introNotesLabel: {
    color: Colors.accent,
    fontSize: 11,
    fontFamily: Fonts.sansSemi,
    letterSpacing: 0.4,
    textTransform: 'uppercase',
  },
  introNoteLine: {
    color: Colors.textSecondary,
    fontSize: 13,
    lineHeight: 18,
    fontFamily: Fonts.sans,
  },
  introNoteWho: {
    color: Colors.text,
    fontFamily: Fonts.sansSemi,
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
  closedBox: { gap: 10, alignItems: 'flex-start' },
  reopenBtn: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: Radii.full,
    backgroundColor: Colors.accent,
  },
  reopenBtnTxt: {
    color: Colors.bg,
    fontFamily: Fonts.sansBold,
    fontSize: 13,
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
  metaRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    marginTop: 2,
  },
  streakHint: {
    flex: 1,
    color: Colors.textMuted,
    fontSize: 11,
    lineHeight: 15,
    fontFamily: Fonts.sans,
  },
  count: {
    color: Colors.textMuted,
    fontSize: 11,
    textAlign: 'right',
    fontFamily: Fonts.sansMedium,
    flexShrink: 0,
  },
  countWarn: { color: Colors.accent },
});
