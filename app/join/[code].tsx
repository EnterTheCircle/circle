import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { PrimaryButton } from '@/components/ui';
import { Colors, Radii } from '@/constants/theme';
import { useApp } from '@/context/AppContext';
import { api, apiEnabled } from '@/lib/api';
import { getApiToken } from '@/lib/circleAuth';
import { consumeInvite } from '@/lib/connectMethods';
import { isCircleInviteCode, isPulseLinkCode, isReferralCode } from '@/lib/joinUrl';
import { stashPendingJoin } from '@/lib/pendingJoin';

/**
 * Deep link router:
 * - ref-… → personal app invite → soft-add inviter to your Known
 * - c-… → Circle QR/link proof
 */
export default function JoinLink() {
  const { code } = useLocalSearchParams<{ code: string }>();
  const router = useRouter();
  const { showToast, hasSignedUp, refreshNetwork, networkFirst } = useApp();
  const [busy, setBusy] = useState(false);
  const [waitingPeer, setWaitingPeer] = useState<{ id: string; name: string } | null>(null);
  const token = decodeURIComponent(String(code || '')).trim();
  const referral = isReferralCode(token);
  const circleInvite = isCircleInviteCode(token);
  const pulseLink = isPulseLinkCode(token);

  useEffect(() => {
    if (!waitingPeer) return;
    const t = setInterval(() => {
      void refreshNetwork();
    }, 2000);
    return () => clearInterval(t);
  }, [refreshNetwork, waitingPeer]);

  useEffect(() => {
    if (!waitingPeer) return;
    if (!networkFirst.some((p) => p.id === waitingPeer.id)) return;
    void refreshNetwork();
    router.replace({
      pathname: '/connect-success',
      params: {
        name: waitingPeer.name,
        method: 'One-time link',
        personId: waitingPeer.id,
      },
    });
  }, [networkFirst, refreshNetwork, router, waitingPeer]);

  const ask = async () => {
    if (!token) return;
    if (!hasSignedUp) {
      await stashPendingJoin(token);
      showToast('Sign in to continue');
      router.replace('/signup');
      return;
    }
    setBusy(true);
    try {
      if (pulseLink) {
        if (!apiEnabled) {
          showToast('Sign in online to use a Pulse link', { tone: 'error' });
          return;
        }
        const auth = await getApiToken();
        if (!auth) {
          showToast('Sign in to continue', { tone: 'error' });
          router.replace('/signup');
          return;
        }
        const opened = await api.openPulseLink(auth, token);
        if (!opened.ok) {
          showToast(opened.error || 'That Pulse link isn’t active.', { tone: 'error' });
          return;
        }
        router.replace({
          pathname: '/pulse/[id]',
          params: { id: 'new', peerId: opened.peerId, linkCode: token },
        });
        return;
      }

      if (referral) {
        if (!apiEnabled) {
          showToast('Sign in online to use invites');
          return;
        }
        const auth = await getApiToken();
        if (!auth) {
          showToast('Sign in to continue');
          router.replace('/signup');
          return;
        }
        const res = await api.referralApply({ code: token }, auth);
        if (!res.ok) {
          showToast(res.error || 'That invite isn’t valid.');
          return;
        }
        void refreshNetwork();
        showToast(
          res.alreadyConnected || res.connected
            ? `You’re in Circle with ${res.inviter?.name || 'them'}`
            : `${res.inviter?.name || 'They’re'} on your Known`
        );
        router.replace('/(tabs)');
        return;
      }

      if (!circleInvite) {
        showToast('That invite isn’t valid.');
        return;
      }

      const res = await consumeInvite(token);
      if (!res.ok) {
        showToast(res.error);
        return;
      }
      const peerName = res.peer?.name || 'Invite link peer';
      if (res.status === 'pending_confirm') {
        showToast(`Waiting on ${peerName} to confirm`);
        if (res.peer?.id) setWaitingPeer({ id: res.peer.id, name: peerName });
        return;
      }
      if (res.peer?.id) void refreshNetwork();
      router.replace({
        pathname: '/connect-success',
        params: {
          name: peerName,
          method: 'One-time link',
          ...(res.peer?.id ? { personId: res.peer.id } : {}),
        },
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={styles.page}>
      <Text style={styles.kicker}>{pulseLink ? 'Pulse' : referral ? 'Invite' : 'Circle'}</Text>
      <Text style={styles.title}>{pulseLink ? 'Pulse' : referral ? 'Join' : 'Connect'}</Text>
      <Text style={styles.body}>
        {waitingPeer
          ? `Waiting on ${waitingPeer.name} to confirm. You’ll land in Circle as soon as they do.`
          : pulseLink
            ? 'Opens Pulse so you can message them without Circle or an intro. Their open topics still apply.'
            : referral
              ? 'Adds the person who invited you to Known.'
              : 'One-time link. Mutual Known already lands Circle. Otherwise they confirm.'}
      </Text>
      <View style={styles.slug}>
        <Text style={styles.slugTxt}>{token || '—'}</Text>
      </View>
      <PrimaryButton
        title={
          waitingPeer
            ? 'Waiting…'
            : busy
              ? 'Working…'
              : pulseLink
                ? 'Open Pulse'
                : referral
                  ? 'Add to Known'
                  : 'Connect'
        }
        onPress={() => void ask()}
        disabled={busy || !token || !!waitingPeer}
      />
      <Pressable onPress={() => router.replace('/')} style={{ marginTop: 16 }}>
        <Text style={styles.back}>Back to Circle</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  page: {
    flex: 1,
    backgroundColor: Colors.bg,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 28,
  },
  kicker: {
    color: Colors.accent,
    fontWeight: '800',
    letterSpacing: 1.2,
    textTransform: 'uppercase',
    fontSize: 12,
  },
  title: { color: Colors.text, fontSize: 36, fontWeight: '800', marginTop: 8 },
  body: {
    color: Colors.textSecondary,
    textAlign: 'center',
    maxWidth: 460,
    lineHeight: 22,
    marginTop: 10,
    marginBottom: 18,
  },
  slug: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: Radii.full,
    borderWidth: 1,
    borderColor: 'rgba(214,180,119,0.4)',
    marginBottom: 18,
    backgroundColor: Colors.bgCard,
  },
  slugTxt: { color: Colors.accent, fontWeight: '800', fontSize: 16 },
  back: { color: Colors.textMuted, fontWeight: '700' },
});
