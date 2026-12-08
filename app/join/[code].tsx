import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { PrimaryButton } from '@/components/ui';
import { Colors, Radii } from '@/constants/theme';
import { useApp } from '@/context/AppContext';
import { consumeInvite } from '@/lib/connectMethods';

/** One-time invite link — burns after a successful deliberate redeem. */
export default function JoinLink() {
  const { code } = useLocalSearchParams<{ code: string }>();
  const router = useRouter();
  const { showToast, hasSignedUp, addConnection, refreshNetwork } = useApp();
  const [busy, setBusy] = useState(false);
  const token = decodeURIComponent(String(code || '')).trim();

  const ask = async () => {
    if (!hasSignedUp) {
      showToast('Sign in first, then open the link again.');
      router.replace('/signup');
      return;
    }
    setBusy(true);
    try {
      const res = await consumeInvite(token);
      if (!res.ok) {
        showToast(res.error);
        return;
      }
      const peerName = res.peer?.name || 'Invite link peer';
      if (res.peer?.id) {
        addConnection(res.peer.id, { method: 'link', howWeMet: 'One-time link', name: peerName });
        void refreshNetwork();
      }
      router.replace({
        pathname: '/connect-success',
        params: { name: peerName, method: 'One-time link' },
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={styles.page}>
      <Text style={styles.kicker}>Invite</Text>
      <Text style={styles.title}>Join</Text>
      <Text style={styles.body}>One-time link. Then it burns.</Text>
      <View style={styles.slug}>
        <Text style={styles.slugTxt}>{token || '—'}</Text>
      </View>
      <PrimaryButton
        title={busy ? 'Connecting…' : 'Connect'}
        onPress={() => void ask()}
        disabled={busy || !token}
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
    borderColor: 'rgba(196,165,116,0.4)',
    marginBottom: 18,
    backgroundColor: Colors.bgCard,
  },
  slugTxt: { color: Colors.accent, fontWeight: '800', fontSize: 16 },
  back: { color: Colors.textMuted, fontWeight: '700' },
});
