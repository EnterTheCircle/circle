import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Platform, Pressable, Share, StyleSheet, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import QRCode from 'react-native-qrcode-svg';
import { KeyboardScreen } from '@/components/KeyboardScreen';
import { BackArrow, PrimaryButton } from '@/components/ui';
import { Colors, Fonts, Radii, Spacing } from '@/constants/theme';
import { useApp } from '@/context/AppContext';
import { api, apiEnabled } from '@/lib/api';
import { getApiToken } from '@/lib/circleAuth';
import { isCircleInviteCode, isPulseLinkCode, isReferralCode } from '@/lib/joinUrl';
import { loadQrScanner } from '@/lib/qrScanner';
import { copyText } from '@/lib/copyText';
import {
  confirmInvite,
  consumeInvite,
  getActiveInvite,
  inviteCodeFromInput,
  inviteDisplayUrl,
  regenerateInvite,
  type InviteToken,
} from '@/lib/connectMethods';

export default function ConnectQrScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { showToast, refreshNetwork, networkFirst } = useApp();
  const [invite, setInvite] = useState<InviteToken | null>(null);
  const [entered, setEntered] = useState('');
  const [busy, setBusy] = useState(false);
  const [waitingPeer, setWaitingPeer] = useState<{ id: string; name: string } | null>(null);
  const [ownerPending, setOwnerPending] = useState<
    { id: string; redeemerId: string; redeemerName: string }[]
  >([]);
  const finishedRef = useRef(false);
  const [Scanner] = useState(() => loadQrScanner());
  const [scanning, setScanning] = useState(false);
  const [copied, setCopied] = useState(false);

  const refresh = useCallback(async () => {
    const next = await getActiveInvite();
    setInvite((prev) => (prev?.token === next.token ? prev : next));
  }, []);

  const goConnected = useCallback(
    (peerName: string, peerId?: string) => {
      if (finishedRef.current) return;
      finishedRef.current = true;
      if (peerId) void refreshNetwork();
      router.push({
        pathname: '/connect-success',
        params: {
          name: peerName,
          method: 'QR code',
          ...(peerId ? { personId: peerId } : {}),
        },
      });
    },
    [refreshNetwork, router]
  );

  const loadOwnerPending = useCallback(async () => {
    if (!apiEnabled) return;
    const token = await getApiToken();
    if (!token) return;
    const res = await api.invitePending(token);
    if (res.ok) setOwnerPending(res.pending || []);
  }, []);

  useEffect(() => {
    void (async () => {
      await refresh();
      await loadOwnerPending();
    })();
  }, [refresh, loadOwnerPending]);

  // Whoever lands in Circle while this screen is open came through a code: someone redeemed
  // ours (instantly when both saved each other as Known) or the owner confirmed our redeem.
  const circleIdsRef = useRef<Set<string> | null>(null);
  const checkCircle = useCallback(async () => {
    if (!apiEnabled || finishedRef.current) return;
    const token = await getApiToken();
    if (!token) return;
    const res = await api.network(token);
    if (!res.ok || finishedRef.current) return;
    const first = (res.first || []) as { id: string; name?: string }[];
    const seen = circleIdsRef.current;
    circleIdsRef.current = new Set(first.map((p) => p.id));
    if (!seen) return;
    const arrived = first.find((p) => !seen.has(p.id));
    if (arrived) goConnected(arrived.name || 'Peer', arrived.id);
  }, [goConnected]);

  useEffect(() => {
    void checkCircle();
    const t = setInterval(() => {
      void loadOwnerPending();
      void checkCircle();
      void refresh();
    }, 2000);
    return () => clearInterval(t);
  }, [checkCircle, loadOwnerPending, refresh]);

  useEffect(() => {
    if (!waitingPeer) return;
    if (networkFirst.some((p) => p.id === waitingPeer.id)) {
      goConnected(waitingPeer.name, waitingPeer.id);
    }
  }, [goConnected, networkFirst, waitingPeer]);

  const onRefresh = async () => {
    setBusy(true);
    try {
      const next = await regenerateInvite();
      setInvite(next);
      showToast('New code ready');
    } finally {
      setBusy(false);
    }
  };

  const shareCode = async () => {
    const code = invite?.token?.trim();
    if (!code) {
      showToast('Sign in to share a code');
      return;
    }
    const message = `Add me on Circle. Scan my QR or enter this code:\n\n${code}`;
    try {
      if (Platform.OS === 'web' && typeof navigator !== 'undefined' && navigator.share) {
        await navigator.share({ title: 'Circle', text: message });
      } else {
        await Share.share({ message });
      }
    } catch {
      /* cancelled */
    }
  };

  const copyCode = async () => {
    const code = invite?.token?.trim();
    if (!code) return;
    if (!(await copyText(code))) {
      await shareCode();
      return;
    }
    setCopied(true);
    showToast('Code copied');
    setTimeout(() => setCopied(false), 1600);
  };

  const redeem = async (raw: string) => {
    const token = inviteCodeFromInput(raw);
    if (!token) {
      showToast('Enter their code');
      return;
    }
    setBusy(true);
    try {
      const res = await consumeInvite(token);
      if (!res.ok) {
        showToast(res.error);
        return;
      }
      const peerName = res.peer?.name || 'Peer';
      if (res.alreadyConnected && res.peer?.id) {
        finishedRef.current = true;
        showToast(`${peerName} is already in your Circle`);
        router.replace({ pathname: '/person/[id]', params: { id: res.peer.id } });
        return;
      }
      if (res.status === 'pending_confirm') {
        showToast(`Waiting on ${peerName} to confirm`);
        if (res.peer?.id) setWaitingPeer({ id: res.peer.id, name: peerName });
        return;
      }
      goConnected(peerName, res.peer?.id);
    } finally {
      setBusy(false);
    }
  };

  const onScanned = (data: string) => {
    setScanning(false);
    const code = inviteCodeFromInput(data);
    if (isCircleInviteCode(code)) {
      if (code.toLowerCase() === invite?.token?.toLowerCase()) {
        showToast('That’s your own code');
        return;
      }
      void redeem(code);
      return;
    }
    if (isPulseLinkCode(code) || isReferralCode(code)) {
      router.push({ pathname: '/join/[code]', params: { code } });
      return;
    }
    showToast('That isn’t a Circle code');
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

      <Text style={styles.title}>QR code</Text>
      <Text style={styles.sub}>
        For meeting in person. Works once, then refreshes.
      </Text>

      <View style={styles.card}>
        <Pressable
          onPress={() => void onRefresh()}
          disabled={busy}
          hitSlop={10}
          style={({ pressed }) => [styles.refresh, { opacity: pressed || busy ? 0.5 : 1 }]}
          accessibilityRole="button"
          accessibilityLabel="New code"
        >
          <Ionicons name="refresh" size={18} color={Colors.accent} />
        </Pressable>
        <View style={styles.qrFrame}>
          {invite?.token ? (
            <QRCode
              value={inviteDisplayUrl(invite.token)}
              size={196}
              backgroundColor="#F4F0E8"
              color="#0B0B0B"
              ecl="M"
            />
          ) : (
            <View style={styles.qrPlaceholder} />
          )}
        </View>
        <Pressable
          onPress={() => void copyCode()}
          disabled={!invite?.token}
          style={({ pressed }) => [styles.codePill, pressed && { opacity: 0.7 }]}
          accessibilityRole="button"
          accessibilityLabel={`Copy code ${invite?.token || ''}`}
        >
          <Text style={styles.token} selectable>
            {invite?.token || 'Loading…'}
          </Text>
          {invite?.token ? (
            <Ionicons
              name={copied ? 'checkmark' : 'copy-outline'}
              size={16}
              color={copied ? Colors.success : Colors.accent}
            />
          ) : null}
        </Pressable>
        <Text style={styles.hint}>
          {invite?.token
            ? 'They scan this, or enter the code manually.'
            : 'Sign in required to mint a code.'}
        </Text>
        <PrimaryButton
          title="Share code"
          icon="share-outline"
          variant="secondary"
          onPress={() => void shareCode()}
          disabled={busy || !invite?.token}
          style={{ marginTop: 14, alignSelf: 'stretch' }}
        />
      </View>

      {ownerPending.map((p) => (
        <View key={p.id} style={styles.waitCard}>
          <Text style={styles.waitTitle}>{p.redeemerName || 'Someone'} used your code</Text>
          <Text style={styles.waitBody}>Confirm to add them to Circle.</Text>
          <PrimaryButton
            title={busy ? 'Working…' : 'Confirm'}
            onPress={() => {
              void (async () => {
                setBusy(true);
                try {
                  const res = await confirmInvite(p.id);
                  if (!res.ok) {
                    showToast(res.error);
                    return;
                  }
                  setOwnerPending((prev) => prev.filter((x) => x.id !== p.id));
                  goConnected(res.peer?.name || p.redeemerName || 'Peer', res.peer?.id || p.redeemerId);
                } finally {
                  setBusy(false);
                }
              })();
            }}
            disabled={busy}
            style={{ marginTop: 10 }}
          />
        </View>
      ))}

      {waitingPeer ? (
        <View style={styles.waitCard}>
          <Text style={styles.waitTitle}>Waiting on {waitingPeer.name}</Text>
          <Text style={styles.waitBody}>They need to confirm before you’re both in Circle.</Text>
        </View>
      ) : null}

      {Scanner ? (
        <>
          <PrimaryButton
            title="Scan their code"
            icon="camera-outline"
            onPress={() => setScanning(true)}
            disabled={busy}
            style={{ marginBottom: 22 }}
          />
          <Scanner
            visible={scanning}
            onClose={() => setScanning(false)}
            onScanned={onScanned}
          />
        </>
      ) : null}

      <Text style={styles.or}>MANUALLY ENTER THEIR CODE</Text>
      <TextInput
        value={entered}
        onChangeText={setEntered}
        placeholder="Code from their screen"
        placeholderTextColor={Colors.textMuted}
        autoCapitalize="none"
        autoCorrect={false}
        maxLength={80}
        style={styles.input}
      />
      <PrimaryButton
        title={busy ? 'Adding…' : 'Add'}
        onPress={() => void redeem(entered)}
        disabled={busy || !entered.trim()}
      />
    </KeyboardScreen>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.bg },
  back: { marginBottom: 16 },
  backText: { color: Colors.text, marginLeft: 2, fontFamily: Fonts.sansMedium },
  title: { color: Colors.text, fontSize: 26, fontFamily: Fonts.sansSemi, letterSpacing: -0.4 },
  sub: {
    color: Colors.textSecondary,
    marginTop: 8,
    marginBottom: 18,
    lineHeight: 21,
    fontFamily: Fonts.sans,
  },
  card: {
    backgroundColor: Colors.bgElevated,
    borderRadius: Radii.xl,
    borderWidth: 1,
    borderColor: Colors.borderStrong,
    padding: 20,
    marginBottom: 22,
    alignItems: 'center',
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
  waitTitle: { color: Colors.accent, fontFamily: Fonts.sansSemi, fontSize: 14 },
  waitBody: { color: Colors.textSecondary, fontSize: 13, lineHeight: 18 },
  qrFrame: {
    padding: 14,
    borderRadius: 16,
    backgroundColor: '#F4F0E8',
  },
  qrPlaceholder: { width: 196, height: 196, backgroundColor: 'rgba(20,18,16,0.06)' },
  refresh: {
    position: 'absolute',
    top: 14,
    right: 14,
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Colors.accentSoft,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(214,180,119,0.4)',
    zIndex: 2,
  },
  codePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 16,
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: Radii.full,
    backgroundColor: 'rgba(245,236,220,0.06)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Colors.borderStrong,
  },
  token: {
    color: Colors.text,
    fontSize: 15,
    fontFamily: Fonts.sansSemi,
    letterSpacing: 0.4,
    fontVariant: ['tabular-nums'],
  },
  hint: {
    color: Colors.textMuted,
    fontSize: 12,
    lineHeight: 16,
    textAlign: 'center',
    marginTop: 8,
    fontFamily: Fonts.sans,
  },
  or: {
    color: Colors.textMuted,
    fontSize: 11,
    fontFamily: Fonts.sansSemi,
    letterSpacing: 1.2,
    marginBottom: 10,
  },
  input: {
    borderWidth: 1,
    borderColor: Colors.borderStrong,
    borderRadius: 12,
    color: Colors.text,
    paddingHorizontal: 14,
    paddingVertical: 12,
    marginBottom: 12,
    fontSize: 16,
    alignSelf: 'stretch',
    fontFamily: Fonts.sans,
  },
});
