import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { KeyboardScreen } from '@/components/KeyboardScreen';
import { PrimaryButton } from '@/components/ui';
import { Colors, Fonts, Radii, Spacing, Typography } from '@/constants/theme';
import { useApp } from '@/context/AppContext';
import { getMyRunningPhrase } from '@/lib/connectMethods';
import { getApiToken, getSession } from '@/lib/circleAuth';
import { apiEnabled } from '@/lib/api';
import { submitPeerPhrase, type PhrasePending } from '@/lib/phraseConnect';

export default function ConnectPhraseScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { showToast, profile, addConnection, refreshNetwork } = useApp();
  const [phrase, setPhrase] = useState('…');
  const [left, setLeft] = useState(30);
  const [their, setTheir] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [signedIn, setSignedIn] = useState(true);
  const [outgoing, setOutgoing] = useState<PhrasePending | null>(null);
  const [incoming, setIncoming] = useState<PhrasePending | null>(null);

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

    const pending = (live.pending || []).filter((p) => p.status === 'pending');
    const outHit =
      pending.find((p) => myId && p.activatorId === myId) ||
      pending.find((p) => !myId && p.activatorPhrase) ||
      null;
    const inHit =
      pending.find(
        (p) => myId && (p as PhrasePending & { peerId?: string }).peerId === myId
      ) || null;

    setOutgoing(outHit);
    setIncoming(inHit && inHit.id !== outHit?.id ? inHit : null);

    // Help the peer finish: prefill frozen words they must enter.
    if (inHit?.activatorPhrase) {
      setTheir((prev) => (prev.trim() ? prev : inHit.activatorPhrase));
    }
  }, []);

  useEffect(() => {
    void tick();
    const t = setInterval(() => void tick(), 1000);
    return () => clearInterval(t);
  }, [tick]);

  const finishConnected = async (peerName: string, peerId?: string) => {
    const id = peerId || peerName;
    addConnection(id, {
      method: 'phrase',
      howWeMet: 'Running phrase',
      name: peerName,
    });
    void refreshNetwork();
    showToast(`In Circle with ${peerName}`);
    router.push({
      pathname: '/connect-success',
      params: { name: peerName, method: 'Running phrase' },
    });
  };

  const submit = async (overridePhrase?: string) => {
    if (busy) return;
    const typed = (overridePhrase ?? their).trim();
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
      showToast('Waiting — show them your frozen phrase below');
      await tick();
    } finally {
      setBusy(false);
    }
  };

  const hoursLeft = (expiresAt?: number) => {
    if (!expiresAt || expiresAt <= Date.now()) return null;
    return Math.max(1, Math.ceil((expiresAt - Date.now()) / (60 * 60 * 1000)));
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
      <Pressable onPress={() => router.back()} style={styles.back}>
        <Ionicons name="chevron-back" size={22} color={Colors.text} />
        <Text style={styles.backText}>Back</Text>
      </Pressable>

      <Text style={styles.title}>Phrase</Text>
      <Text style={styles.sub}>
        1) Type their live words → Continue.{'\n'}
        2) They type your frozen words (below) within 2 hours → Circle.
      </Text>

      {!signedIn ? (
        <View style={styles.waitCard}>
          <Text style={styles.waitTitle}>Sign in required</Text>
          <Text style={styles.waitBody}>Both people must be signed in.</Text>
        </View>
      ) : null}

      <View style={styles.phraseCard}>
        <Text style={styles.label}>YOUR LIVE PHRASE · {left}s</Text>
        <Text style={styles.phrase}>{phrase}</Text>
        <View style={styles.track}>
          <View style={[styles.fill, { width: `${(left / 30) * 100}%` }]} />
        </View>
      </View>

      {outgoing ? (
        <View style={styles.waitCard}>
          <Text style={styles.waitTitle}>
            Waiting on {outgoing.peerName || 'them'} · {hoursLeft(outgoing.expiresAt) ?? '—'}h left
          </Text>
          <Text style={styles.waitBody}>They must type these exact words:</Text>
          <Text style={styles.frozen} selectable>
            {outgoing.activatorPhrase}
          </Text>
          <Text style={styles.waitBody}>Show them this card — live phrase above will keep changing.</Text>
        </View>
      ) : null}

      {incoming ? (
        <View style={[styles.waitCard, styles.incomingCard]}>
          <Text style={styles.waitTitle}>
            {incoming.activatorName || 'Someone'} entered your phrase
          </Text>
          <Text style={styles.waitBody}>Type their frozen words to add them to Circle:</Text>
          <Text style={styles.frozen} selectable>
            {incoming.activatorPhrase}
          </Text>
          <PrimaryButton
            title="Confirm & add to Circle"
            onPress={() => void submit(incoming.activatorPhrase)}
            disabled={busy}
            style={{ marginTop: 8 }}
          />
        </View>
      ) : null}

      <Text style={styles.or}>THEIR PHRASE</Text>
      <TextInput
        value={their}
        onChangeText={setTheir}
        placeholder="two word phrase"
        placeholderTextColor={Colors.textMuted}
        autoCapitalize="none"
        autoCorrect={false}
        style={styles.input}
        onSubmitEditing={() => void submit()}
      />
      {error ? <Text style={styles.error}>{error}</Text> : null}
      <PrimaryButton
        title={busy ? 'Checking…' : 'Continue'}
        onPress={() => void submit()}
        disabled={busy || !their.trim()}
      />
    </KeyboardScreen>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.bg },
  back: { flexDirection: 'row', alignItems: 'center', marginBottom: 16 },
  backText: { color: Colors.text, marginLeft: 2, fontFamily: Fonts.sansMedium },
  title: { ...Typography.title },
  sub: { ...Typography.bodySm, marginTop: 8, marginBottom: 18, lineHeight: 20 },
  phraseCard: {
    backgroundColor: Colors.bgElevated,
    borderRadius: Radii.xl,
    borderWidth: 1,
    borderColor: 'rgba(196,165,116,0.4)',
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
  waitCard: {
    backgroundColor: Colors.accentSoft,
    borderRadius: Radii.lg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(196,165,116,0.4)',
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
