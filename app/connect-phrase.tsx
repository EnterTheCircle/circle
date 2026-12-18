import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Animated, Easing, StyleSheet, Text, TextInput, View } from 'react-native';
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
  const [bar] = useState(() => new Animated.Value(1));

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
      if (res.mode === 'connected' && res.alreadyConnected && res.peerId) {
        finishedRef.current = true;
        showToast(`${res.peerName} is already in your Circle`);
        router.replace({ pathname: '/person/[id]', params: { id: res.peerId } });
        return;
      }
      if (res.mode === 'connected') {
        await finishConnected(res.peerName, res.peerId);
        return;
      }
      setTheir('');
      showToast('Waiting. Read them your words');
      await tick();
    } finally {
      setBusy(false);
    }
  };

  // Drain continuously; when the words rotate, glide back to full instead of snapping.
  const barPlan = useRef<{ anim: Animated.CompositeAnimation; endAt: number } | null>(null);
  useEffect(() => {
    const secs = Math.max(0, left);
    const target = secs / 30;
    const endAt = Date.now() + secs * 1000;
    if (barPlan.current && Math.abs(barPlan.current.endAt - endAt) < 1500) return;
    barPlan.current?.anim.stop();
    barPlan.current = null;
    bar.stopAnimation((current) => {
      const glide = Math.abs(current - target) > 0.06;
      const steps: Animated.CompositeAnimation[] = [];
      if (glide) {
        steps.push(
          Animated.timing(bar, {
            toValue: target,
            duration: GLIDE_MS,
            easing: Easing.inOut(Easing.cubic),
            useNativeDriver: true,
          })
        );
      }
      steps.push(
        Animated.timing(bar, {
          toValue: 0,
          duration: Math.max(0, secs * 1000 - (glide ? GLIDE_MS : 0)),
          easing: Easing.linear,
          useNativeDriver: true,
        })
      );
      const anim = Animated.sequence(steps);
      barPlan.current = { anim, endAt };
      anim.start();
    });
  }, [left, bar]);
  useEffect(() => () => barPlan.current?.anim.stop(), []);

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
      <Text style={styles.sub}>Swap two words. You’re connected.</Text>

      {!signedIn ? (
        <View style={styles.waitCard}>
          <Text style={styles.waitTitle}>Sign in to connect</Text>
        </View>
      ) : null}

      <View style={styles.phraseCard}>
        <View style={styles.labelRow}>
          <Step n={1} label="SAY YOURS" />
          <View style={styles.flipRow} accessibilityLabel={`${left} seconds left`}>
            {String(Math.max(0, left))
              .padStart(2, '0')
              .split('')
              .map((d, i) => (
                <FlipDigit key={i} value={d} />
              ))}
            <Text style={styles.flipUnit}>s</Text>
          </View>
        </View>
        <Text style={styles.phrase}>{phrase}</Text>
        <View style={styles.track}>
          <Animated.View style={[styles.fill, { transform: [{ scaleX: bar }] }]} />
        </View>
      </View>

      {outgoing && outgoing.activatorPhrase ? (
        <View style={styles.waitCard}>
          <Text style={styles.waitTitle}>
            Waiting on {outgoing.peerName || 'them'}
            {hoursLeft(outgoing.expiresAt) ? ` · ${hoursLeft(outgoing.expiresAt)}h` : ''}
          </Text>
          <Text style={styles.frozen} selectable>
            {outgoing.activatorPhrase}
          </Text>
          <Text style={styles.waitBody}>Read these to them</Text>
        </View>
      ) : null}

      {incoming ? (
        <View style={[styles.waitCard, styles.incomingCard]}>
          <Text style={[styles.waitTitle, styles.incomingTitle]}>
            {incoming.activatorName || 'Someone'} has your words
          </Text>
          <Text style={styles.waitBody}>Type the words on their screen</Text>
        </View>
      ) : null}

      <Step n={2} label="TYPE THEIRS" style={styles.step2} />
      <TextInput
        value={their}
        onChangeText={setTheir}
        placeholder="their two words"
        placeholderTextColor={Colors.textMuted}
        autoCapitalize="none"
        autoCorrect={false}
        maxLength={48}
        style={styles.input}
        onSubmitEditing={() => void submit()}
      />
      {error ? <Text style={styles.error}>{error}</Text> : null}
      <PrimaryButton
        title={busy ? 'Checking…' : 'Connect'}
        onPress={() => void submit()}
        disabled={busy || !their.trim()}
      />
    </KeyboardScreen>
  );
}

function Step({ n, label, style }: { n: number; label: string; style?: object }) {
  return (
    <View style={[styles.stepRow, style]}>
      <View style={styles.stepBadge}>
        <Text style={styles.stepNum}>{n}</Text>
      </View>
      <Text style={styles.label}>{label}</Text>
    </View>
  );
}

const GLIDE_MS = 900;
const FLIP_MS = 720;
const TILE_H = 30;
const HALF = TILE_H / 2;
const TILE_BG = '#2A2621';

function Half({ digit, bottom }: { digit: string; bottom?: boolean }) {
  return (
    <View style={[styles.half, bottom ? styles.halfBottom : styles.halfTop]}>
      <Text style={[styles.flipDigit, bottom && { marginTop: -HALF }]}>{digit}</Text>
    </View>
  );
}

/**
 * Split-flap tile. The new top half sits behind the old one; the old top flap folds down to the
 * seam, then the new bottom flap folds down over the old bottom half.
 */
function FlipDigit({ value }: { value: string }) {
  const [state, setState] = useState(() => ({
    prev: value,
    cur: value,
    flip: new Animated.Value(1),
  }));
  if (state.cur !== value) {
    setState({ prev: state.cur, cur: value, flip: new Animated.Value(0) });
  }
  const { prev, cur, flip } = state;

  useEffect(() => {
    const anim = Animated.timing(flip, {
      toValue: 1,
      duration: FLIP_MS,
      easing: Easing.inOut(Easing.quad),
      useNativeDriver: true,
    });
    anim.start();
    return () => anim.stop();
  }, [flip]);

  return (
    <View style={styles.flipTile}>
      <Half digit={cur} />
      <Half digit={prev} bottom />
      <Animated.View
        style={[
          styles.half,
          styles.halfTop,
          styles.flapTop,
          {
            opacity: flip.interpolate({
              inputRange: [0, 0.5, 0.501, 1],
              outputRange: [1, 1, 0, 0],
            }),
            transform: [
              { perspective: 300 },
              {
                rotateX: flip.interpolate({
                  inputRange: [0, 0.5, 1],
                  outputRange: ['0deg', '-90deg', '-90deg'],
                }),
              },
            ],
          },
        ]}
      >
        <Text style={styles.flipDigit}>{prev}</Text>
      </Animated.View>
      <Animated.View
        style={[
          styles.half,
          styles.halfBottom,
          styles.flapBottom,
          {
            opacity: flip.interpolate({
              inputRange: [0, 0.499, 0.5, 1],
              outputRange: [0, 0, 1, 1],
            }),
            transform: [
              { perspective: 300 },
              {
                rotateX: flip.interpolate({
                  inputRange: [0, 0.5, 1],
                  outputRange: ['90deg', '90deg', '0deg'],
                }),
              },
            ],
          },
        ]}
      >
        <Text style={[styles.flipDigit, { marginTop: -HALF }]}>{cur}</Text>
      </Animated.View>
      <View style={styles.flipSeam} pointerEvents="none" />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.bg },
  labelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  flipRow: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  flipTile: {
    width: 22,
    height: TILE_H,
    borderRadius: 5,
    backgroundColor: TILE_BG,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(214,180,119,0.28)',
    overflow: 'hidden',
  },
  half: {
    position: 'absolute',
    left: 0,
    right: 0,
    height: HALF,
    overflow: 'hidden',
    backgroundColor: TILE_BG,
  },
  halfTop: { top: 0 },
  halfBottom: { top: HALF },
  flapTop: { transformOrigin: 'bottom' },
  flapBottom: { transformOrigin: 'top' },
  flipDigit: {
    height: TILE_H,
    lineHeight: TILE_H,
    textAlign: 'center',
    color: Colors.text,
    fontFamily: Fonts.sansSemi,
    fontSize: 16,
    fontVariant: ['tabular-nums'],
  },
  flipSeam: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: HALF,
    height: StyleSheet.hairlineWidth,
    backgroundColor: 'rgba(0,0,0,0.6)',
  },
  flipUnit: {
    ...Typography.label,
    marginLeft: 2,
  },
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
  fill: {
    height: 4,
    width: '100%',
    backgroundColor: Colors.accent,
    transformOrigin: 'left center',
  },
  stepRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  step2: { marginBottom: 10 },
  stepBadge: {
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: Colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepNum: { color: Colors.bg, fontFamily: Fonts.sansSemi, fontSize: 12 },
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
  incomingTitle: { color: '#67E8F9' },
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
