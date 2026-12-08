import React, { useCallback, useEffect, useState } from 'react';
import { Platform, Pressable, Share, StyleSheet, Text, TextInput, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { KeyboardScreen } from '@/components/KeyboardScreen';
import { PrimaryButton } from '@/components/ui';
import { Colors, Radii, Spacing } from '@/constants/theme';
import { useApp } from '@/context/AppContext';
import {
  consumeInvite,
  getActiveInvite,
  inviteDisplayUrl,
  regenerateInvite,
  type InviteToken,
} from '@/lib/connectMethods';

export default function ConnectLinkScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { showToast, addConnection, refreshNetwork } = useApp();
  const [invite, setInvite] = useState<InviteToken | null>(null);
  const [redeem, setRedeem] = useState('');
  const [busy, setBusy] = useState(false);

  const refresh = useCallback(async () => {
    setInvite(await getActiveInvite());
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const url = invite ? inviteDisplayUrl(invite.token) : '';

  const copy = async () => {
    if (!url) return;
    try {
      if (Platform.OS === 'web' && typeof navigator !== 'undefined' && navigator.clipboard) {
        await navigator.clipboard.writeText(url);
        showToast('Copied');
        return;
      }
      await Share.share({ message: url });
    } catch {
      showToast(url);
    }
  };

  const onRegenerate = async () => {
    setBusy(true);
    try {
      const next = await regenerateInvite();
      setInvite(next);
      showToast('New link ready');
    } finally {
      setBusy(false);
    }
  };

  const onRedeem = async () => {
    if (!redeem.trim()) return;
    setBusy(true);
    try {
      const res = await consumeInvite(redeem.trim());
      if (!res.ok) {
        showToast(res.error);
        return;
      }
      const peerName = res.peer?.name || 'Invite link peer';
      if (res.peer?.id) {
        addConnection(res.peer.id, { method: 'link', howWeMet: 'One-time link', name: peerName });
        void refreshNetwork();
      }
      router.push({
        pathname: '/connect-success',
        params: { name: peerName, method: 'One-time link' },
      });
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
      <Pressable onPress={() => router.back()} style={styles.back}>
        <Ionicons name="chevron-back" size={22} color={Colors.text} />
        <Text style={styles.backText}>Methods</Text>
      </Pressable>

      <Text style={styles.title}>One-time link</Text>
      <Text style={styles.sub}>Works once.</Text>

      <View style={styles.card}>
        <Text style={styles.label}>YOUR LINK</Text>
        <Text style={styles.token} selectable>
          {invite?.token || '…'}
        </Text>
        <Text style={styles.url} selectable>
          {url || '…'}
        </Text>
        <PrimaryButton title="Share" onPress={() => void copy()} style={{ marginTop: 12 }} />
        <PrimaryButton
          title={busy ? 'Working…' : 'New link'}
          variant="secondary"
          onPress={() => void onRegenerate()}
          disabled={busy}
          style={{ marginTop: 8 }}
        />
      </View>

      <Text style={styles.or}>THEIR CODE</Text>
      <TextInput
        value={redeem}
        onChangeText={setRedeem}
        placeholder="Code"
        placeholderTextColor={Colors.textMuted}
        autoCapitalize="none"
        style={styles.input}
      />
      <PrimaryButton
        title="Redeem"
        onPress={() => void onRedeem()}
        disabled={busy || !redeem.trim()}
      />
    </KeyboardScreen>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.bg },
  back: { flexDirection: 'row', alignItems: 'center', marginBottom: 16 },
  backText: { color: Colors.text, marginLeft: 2, fontWeight: '500' },
  title: { color: Colors.text, fontSize: 26, fontWeight: '800' },
  sub: { color: Colors.textSecondary, marginTop: 8, marginBottom: 18, lineHeight: 21 },
  card: {
    backgroundColor: Colors.bgElevated,
    borderRadius: Radii.xl,
    borderWidth: 1,
    borderColor: Colors.borderStrong,
    padding: 16,
    marginBottom: 22,
  },
  label: { color: Colors.textMuted, fontSize: 11, fontWeight: '800', letterSpacing: 1 },
  token: { color: Colors.text, fontSize: 18, fontWeight: '700', marginTop: 8 },
  url: { color: Colors.textSecondary, fontSize: 13, marginTop: 6 },
  or: {
    color: Colors.textMuted,
    fontSize: 11,
    fontWeight: '800',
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
  },
});
