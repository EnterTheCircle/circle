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
import { listMyPendingActivations, submitPeerPhrase } from '@/lib/phraseConnect';

export default function ConnectPhraseScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { showToast, profile, addConnection, refreshNetwork } = useApp();
  const [phrase, setPhrase] = useState('…');
  const [left, setLeft] = useState(30);
  const [their, setTheir] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [activatedUntil, setActivatedUntil] = useState<number | null>(null);
  const [pendingCount, setPendingCount] = useState(0);

  const tick = useCallback(async () => {
    const live = await getMyRunningPhrase();
    setPhrase(live.phrase);
    setLeft(live.secondsLeft);
    const pending = await listMyPendingActivations();
    setPendingCount(pending.length);
    if (pending[0]) setActivatedUntil(pending[0].expiresAt);
  }, []);

  useEffect(() => {
    void tick();
    const t = setInterval(() => void tick(), 1000);
    return () => clearInterval(t);
  }, [tick]);

  const submit = async () => {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const res = await submitPeerPhrase({
        theirPhrase: their,
        myName: profile.name?.trim() || 'You',
      });
      if (!res.ok) {
        setError(res.error);
        return;
      }
      if (res.mode === 'connected') {
        const peerId = res.peerId || res.peerName;
        addConnection(peerId, {
          method: 'phrase',
          howWeMet: 'Running phrase',
          name: res.peerName,
        });
        void refreshNetwork();
        showToast(`Connected with ${res.peerName}`);
        router.push({
          pathname: '/connect-success',
          params: { name: res.peerName, method: 'Running phrase' },
        });
        return;
      }
      // Activated — waiting on them for up to 2 hours
      setActivatedUntil(res.expiresAt);
      setTheir('');
      showToast('You’re set — they have 2 hours to enter your phrase');
      await tick();
    } finally {
      setBusy(false);
    }
  };

  const hoursLeft =
    activatedUntil && activatedUntil > Date.now()
      ? Math.max(0, Math.ceil((activatedUntil - Date.now()) / (60 * 60 * 1000)))
      : null;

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
        <Text style={styles.backText}>Methods</Text>
      </Pressable>

      <Text style={styles.title}>Running phrase</Text>
      <Text style={styles.sub}>
        Enter theirs to start. They have 2 hours to enter yours — then you’re in Circle.
      </Text>

      <View style={styles.phraseCard}>
        <Text style={styles.label}>YOUR PHRASE · {left}s</Text>
        <Text style={styles.phrase}>{phrase}</Text>
        <View style={styles.track}>
          <View style={[styles.fill, { width: `${(left / 30) * 100}%` }]} />
        </View>
      </View>

      {pendingCount > 0 && hoursLeft != null ? (
        <View style={styles.waitCard}>
          <Text style={styles.waitTitle}>Waiting on them</Text>
          <Text style={styles.waitBody}>
            Your side is active. They have about {hoursLeft}h to enter your phrase.
          </Text>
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
  sub: { ...Typography.bodySm, marginTop: 8, marginBottom: 18 },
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
  },
  waitTitle: { color: Colors.accent, fontFamily: Fonts.sansSemi, fontSize: 14 },
  waitBody: { ...Typography.meta, marginTop: 4, color: Colors.textSecondary },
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
