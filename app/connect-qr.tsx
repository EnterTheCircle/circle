import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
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
  regenerateInvite,
  tokenMatrix,
  type InviteToken,
} from '@/lib/connectMethods';

function QrMatrix({ token }: { token: string }) {
  const matrix = useMemo(() => tokenMatrix(token, 21), [token]);
  return (
    <View style={styles.qr}>
      {matrix.map((row, y) => (
        <View key={y} style={styles.qrRow}>
          {row.map((on, x) => (
            <View key={`${y}-${x}`} style={[styles.qrCell, on && styles.qrCellOn]} />
          ))}
        </View>
      ))}
    </View>
  );
}

export default function ConnectQrScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { showToast, addConnection, refreshNetwork } = useApp();
  const [invite, setInvite] = useState<InviteToken | null>(null);
  const [entered, setEntered] = useState('');
  const [busy, setBusy] = useState(false);

  const refresh = useCallback(async () => {
    setInvite(await getActiveInvite());
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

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

  const redeem = async (token: string) => {
    setBusy(true);
    try {
      const res = await consumeInvite(token);
      if (!res.ok) {
        showToast(res.error);
        return;
      }
      setInvite(await getActiveInvite());
      const peerName = res.peer?.name || 'QR peer';
      if (res.peer?.id) {
        addConnection(res.peer.id, { method: 'qr', howWeMet: 'QR code', name: peerName });
        void refreshNetwork();
      }
      router.push({
        pathname: '/connect-success',
        params: { name: peerName, method: 'QR code' },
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

      <Text style={styles.title}>QR code</Text>
      <Text style={styles.sub}>
        They scan to add you. One use — then this code changes.
      </Text>

      <View style={styles.card}>
        {invite ? <QrMatrix token={invite.token} /> : null}
        <Text style={styles.token} selectable>
          {invite?.token || '…'}
        </Text>
        <Text style={styles.hint}>Show this screen. Don’t share the code as a link.</Text>
        <PrimaryButton
          title={busy ? 'Working…' : 'New code'}
          variant="secondary"
          onPress={() => void onRefresh()}
          disabled={busy}
          style={{ marginTop: 12, alignSelf: 'stretch' }}
        />
      </View>

      <Text style={styles.or}>ENTER THEIR CODE</Text>
      <TextInput
        value={entered}
        onChangeText={setEntered}
        placeholder="Code from their screen"
        placeholderTextColor={Colors.textMuted}
        autoCapitalize="none"
        style={styles.input}
      />
      <PrimaryButton
        title="Add"
        onPress={() => void redeem(entered.trim())}
        disabled={busy || !entered.trim()}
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
    alignItems: 'center',
  },
  token: { color: Colors.text, fontSize: 14, fontWeight: '600', marginTop: 12 },
  hint: {
    color: Colors.textMuted,
    fontSize: 12,
    lineHeight: 16,
    textAlign: 'center',
    marginTop: 10,
  },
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
    alignSelf: 'stretch',
  },
  qr: { gap: 2 },
  qrRow: { flexDirection: 'row', gap: 2 },
  qrCell: {
    width: 10,
    height: 10,
    borderRadius: 1,
    backgroundColor: 'rgba(245,236,220,0.08)',
  },
  qrCellOn: { backgroundColor: Colors.text },
});
