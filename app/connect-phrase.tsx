import React, { useCallback, useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { KeyboardScreen } from '@/components/KeyboardScreen';
import { BackArrow, PrimaryButton } from '@/components/ui';
import { Colors, Fonts, Radii, Spacing, Typography } from '@/constants/theme';
import { useApp } from '@/context/AppContext';
import { getMyRunningPhrase } from '@/lib/connectMethods';
import { getApiToken, getSession } from '@/lib/circleAuth';
import { apiEnabled } from '@/lib/api';
import { submitPeerPhrase, type PhrasePending } from '@/lib/phraseConnect';

export default function ConnectPhraseScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { showToast, profile, refreshNetwork } = useApp();
  const [phrase, setPhrase] = useState('…');
  const [left, setLeft] = useState(30);
  const [their, setTheir] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [signedIn, setSignedIn] = useState(true);
  const [outgoing, setOutgoing] = useState<PhrasePending | null>(null);
  const [incoming, setIncoming] = useState<PhrasePending | null>(null);
  const waitingIdRef = useRef<string | null>(null);
  const finishedRef = useRef(false);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const finishConnected = useCallback(
    async (peerName: string, peerId?: string) => {
      finishedRef.current = true;
      void refreshNetwork();
      router.push({
        pathname: '/connect-success',
        params: {
          name: peerName,
          method: 'Running phrase',
          ...(peerId ? { personId: peerId } : {}),
        },
      });
    },
    [refreshNetwork, router]
  );

  const tick = useCallback(async () => {
    if (apiEnabled) {
      const token = await getApiToken();
      setSignedIn(Boolean(token));
      if (!token) {
        setPhrase('Sign in required');
        setOutgoing(null);
        setIncoming(null);
        return;
      }
    }

    const session = await getSession();
    const myId = session?.userId || '';
    const live = await getMyRunningPhrase();
    setPhrase(live.phrase);
    setLeft(live.secondsLeft);

    // Never keep the frozen words on the phone that must type them (even if API is stale).
    const pending: PhrasePending[] = (live.pending || [])
      .filter((p) => p.status === 'pending' || p.status === 'connected')
      .map((p) => {
        const iAmPeer =
          p.role === 'peer' || (!!myId && p.peerId === myId && p.activatorId !== myId);
        if (!iAmPeer) return p;
        return { ...p, activatorPhrase: '', peerPhrase: '', role: 'peer' as const };
      });
    const outHit =
      pending.find((p) => p.status === 'pending' && myId && p.activatorId === myId) ||
      pending.find((p) => p.status === 'pending' && p.role === 'activator') ||
      null;
    const inHit =
      pending.find(
        (p) =>
          p.status === 'pending' &&
          (p.role === 'peer' ||
            (!!myId && p.peerId === myId && p.activatorId !== myId))
      ) || null;

    if (outHit) waitingIdRef.current = outHit.id;
    const finished = pending.find(
      (p) => p.status === 'connected' && p.id === waitingIdRef.current
    );
    if (finished && !finishedRef.current) {
      finishedRef.current = true;
      const peerName =
        finished.role === 'peer' || finished.activatorId !== myId
          ? finished.activatorName
          : finished.peerName || 'Peer';
      const peerId =
        finished.role === 'peer' || finished.activatorId !== myId
          ? finished.activatorId
          : finished.peerId;
      void finishConnected(peerName || 'Peer', peerId);
      return;
    }

    setOutgoing(outHit ?? null);
    setIncoming(inHit && inHit.id !== outHit?.id ? inHit : null);
  }, [finishConnected]);

  useEffect(() => {
    void (async () => {
      await tick();
    })();
    const t = setInterval(() => {
      setNowMs(Date.now());
      void tick();
    }, 1000);
    return () => clearInterval(t);
  }, [tick]);

  const submit = async () => {
    if (busy) return;
    const typed = their.trim();
    if (!typed) return;
    setBusy(true);
    setError('');
    try {
      if (apiEnabled) {
        const token = await getApiToken();
        if (!token) {
          const msg = 'Sign in to use phrase.';
          setError(msg);
          showToast(msg);
          return;
        }
      }
      const res = await submitPeerPhrase({
        theirPhrase: typed,
        myName: profile.name?.trim() || 'You',
      });
      if (!res.ok) {
        setError(res.error);
        showToast(res.error);
        return;
      }
      if (res.mode === 'connected') {
        await finishConnected(res.peerName, res.peerId);
        return;
      }
      setTheir('');
      showToast('Waiting — tell them your frozen words');
      await tick();
    } finally {
      setBusy(false);
    }
  };

  const hoursLeft = (expiresAt?: number) => {
    if (!expiresAt || expiresAt <= nowMs) return null;
    return Math.max(1, Math.ceil((expiresAt - nowMs) / (60 * 60 * 1000)));
  };

  return (
    <KeyboardScreen
      style={styles.screen}
      contentContainerStyle={{
        paddingTop: insets.top + 12,
        paddingBottom: insets.bottom + 20,
        paddingHorizontal: Spacing.lg,
      }}
    >
      <BackArrow onPress={() => router.back()} style={styles.back} />

      <Text style={styles.title}>Phrase</Text>
      <Text style={styles.sub}>
        Type the words they show you. If you both saved each other as Known, Circle already landed. Otherwise they
        still type yours.
      </Text>

      {!signedIn ? (
        <View style={styles.waitCard}>
          <Text style={styles.waitTitle}>Sign in required</Text>
          <Text style={styles.waitBody}>Both people must be signed in.</Text>
        </View>
      ) : null}

      <View style={styles.phraseCard}>
        <Text style={styles.label}>YOUR LIVE WORDS · {left}s</Text>
        <Text style={styles.phrase}>{phrase}</Text>
        <View style={styles.track}>
          <View style={[styles.fill, { width: `${(left / 30) * 100}%` }]} />
        </View>
        <Text style={styles.hint}>These change every 30s. Only show them if someone is connecting with you now.</Text>
      </View>

      {outgoing && outgoing.activatorPhrase ? (
        <View style={styles.waitCard}>
          <Text style={styles.waitTitle}>
            Waiting on {outgoing.peerName || 'them'}
            {hoursLeft(outgoing.expiresAt) ? ` · ${hoursLeft(outgoing.expiresAt)}h left` : ''}
          </Text>
          <Text style={styles.waitBody}>Tell them these words — they type on their phone:</Text>
          <Text style={styles.frozen} selectable>
            {outgoing.activatorPhrase}
          </Text>
          <Text style={styles.waitBody}>
            These stay frozen until they finish. Your live words above keep changing.
          </Text>
        </View>
      ) : null}

      {incoming ? (
        <View style={[styles.waitCard, styles.incomingCard]}>
          <Text style={styles.waitTitle}>
            {incoming.activatorName || 'Someone'} started with your words
          </Text>
          <Text style={styles.waitBody}>
            Ask them for their frozen phrase, then type it below. It won’t appear on your screen.
          </Text>
        </View>
      ) : null}

      <Text style={styles.or}>{incoming ? 'THEIR FROZEN WORDS' : 'THEIR LIVE WORDS'}</Text>
      <TextInput
        value={their}
        onChangeText={setTheir}
        placeholder="two words they told you"
        placeholderTextColor={Colors.textMuted}
        autoCapitalize="none"
        autoCorrect={false}
        maxLength={48}
        style={styles.input}
        onSubmitEditing={() => void submit()}
      />
      {error ? <Text style={styles.error}>{error}</Text> : null}
      <PrimaryButton
        title={busy ? 'Checking…' : incoming ? 'Confirm & add to Circle' : 'Continue'}
        onPress={() => void submit()}
        disabled={busy || !their.trim()}
      />
    </KeyboardScreen>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.bg },
  back: { marginBottom: 16 },
  title: { ...Typography.title },
  sub: { ...Typography.bodySm, marginTop: 8, marginBottom: 18, lineHeight: 20 },
  phraseCard: {
    backgroundColor: Colors.bgElevated,
    borderRadius: Radii.xl,
    borderWidth: 1,
    borderColor: 'rgba(214,180,119,0.4)',
    padding: 20,
    marginBottom: 16,
  },
  label: { ...Typography.label },
  phrase: {
    color: Colors.text,
    fontFamily: Fonts.sansSemi,
    fontSize: 28,
    marginTop: 8,
    letterSpacing: -0.3,
  },
  track: {
    height: 4,
    borderRadius: 4,
    backgroundColor: 'rgba(245,236,220,0.1)',
    marginTop: 16,
    overflow: 'hidden',
  },
  fill: { height: 4, backgroundColor: Colors.accent },
  hint: {
    ...Typography.caption,
    marginTop: 12,
    color: Colors.textMuted,
  },
  waitCard: {
    backgroundColor: Colors.accentSoft,
    borderRadius: Radii.lg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(214,180,119,0.4)',
    padding: 14,
    marginBottom: 16,
    gap: 6,
  },
  incomingCard: {
    backgroundColor: 'rgba(103, 232, 249, 0.12)',
    borderColor: 'rgba(103, 232, 249, 0.35)',
  },
  waitTitle: { color: Colors.accent, fontFamily: Fonts.sansSemi, fontSize: 14 },
  waitBody: { ...Typography.meta, color: Colors.textSecondary },
  frozen: {
    color: Colors.text,
    fontFamily: Fonts.sansSemi,
    fontSize: 22,
    marginVertical: 4,
  },
  or: { ...Typography.label, marginBottom: 10 },
  input: {
    borderWidth: 1,
    borderColor: Colors.borderStrong,
    borderRadius: 12,
    color: Colors.text,
    paddingHorizontal: 14,
    paddingVertical: 12,
    marginBottom: 8,
    fontSize: 16,
    fontFamily: Fonts.sans,
  },
  error: { color: Colors.danger, fontSize: 13, marginBottom: 6 },
});
