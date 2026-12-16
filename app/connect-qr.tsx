import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Platform, Share, StyleSheet, Text, TextInput, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import QRCode from 'react-native-qrcode-svg';
import { KeyboardScreen } from '@/components/KeyboardScreen';
import { BackArrow, PrimaryButton } from '@/components/ui';
import { Colors, Fonts, Radii, Spacing } from '@/constants/theme';
import { useApp } from '@/context/AppContext';
import { api, apiEnabled } from '@/lib/api';
import { getApiToken } from '@/lib/circleAuth';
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

  const refresh = useCallback(async () => {
    setInvite(await getActiveInvite());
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

  useEffect(() => {
    const t = setInterval(() => {
      void loadOwnerPending();
      if (waitingPeer) void refreshNetwork();
    }, 2000);
    return () => clearInterval(t);
  }, [loadOwnerPending, refreshNetwork, waitingPeer]);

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
    const message = `Add me on Circle.\n\nCode: ${code}\n${inviteDisplayUrl(code)}`;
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
      // Owner's code burns server-side; pull a fresh one for this device if we were showing ours.
      setInvite(await regenerateInvite());
      const peerName = res.peer?.name || 'Peer';
      if (res.status === 'pending_confirm') {
        showToast(`Waiting on ${peerName} to confirm — you’re not both Known yet`);
        if (res.peer?.id) setWaitingPeer({ id: res.peer.id, name: peerName });
        return;
      }
      goConnected(peerName, res.peer?.id);
    } finally {
      setBusy(false);
    }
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
        One use, then it changes. If you both saved each other as Known, Circle already landed. Otherwise you confirm
        after they redeem.
      </Text>

      <View style={styles.card}>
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
        <Text style={styles.token} selectable>
          {invite?.token || 'Loading…'}
        </Text>
        <Text style={styles.hint}>
          {invite?.token
            ? 'They can scan this, or type the code below.'
            : 'Sign in required to mint a code.'}
        </Text>
        <PrimaryButton
          title="Share code"
          onPress={() => void shareCode()}
          disabled={busy || !invite?.token}
          style={{ marginTop: 12, alignSelf: 'stretch' }}
        />
        <PrimaryButton
          title={busy ? 'Working…' : 'New code'}
          variant="secondary"
          onPress={() => void onRefresh()}
          disabled={busy}
          style={{ marginTop: 10, alignSelf: 'stretch' }}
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

      <Text style={styles.or}>ENTER THEIR CODE</Text>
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
  token: {
    color: Colors.text,
    fontSize: 13,
    fontFamily: Fonts.sansSemi,
    marginTop: 14,
    letterSpacing: 0.3,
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
