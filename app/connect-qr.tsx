import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import QRCode from 'react-native-qrcode-svg';
import { KeyboardScreen } from '@/components/KeyboardScreen';
import { PrimaryButton } from '@/components/ui';
import { Colors, Fonts, Radii, Spacing } from '@/constants/theme';
import { useApp } from '@/context/AppContext';
import {
  consumeInvite,
  getActiveInvite,
  regenerateInvite,
  type InviteToken,
} from '@/lib/connectMethods';

export default function ConnectQrScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { showToast, refreshNetwork } = useApp();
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
      // Owner's code burns server-side; pull a fresh one for this device if we were showing ours.
      setInvite(await regenerateInvite());
      const peerName = res.peer?.name || 'Peer';
      if (res.status === 'pending_confirm') {
        showToast(`Waiting on ${peerName} to confirm — you’re not both Known yet`);
        return;
      }
      if (res.peer?.id) void refreshNetwork();
      router.push({
        pathname: '/connect-success',
        params: {
          name: peerName,
          method: 'QR code',
          ...(res.peer?.id ? { personId: res.peer.id } : {}),
        },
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
      <Pressable
        onPress={() => router.back()}
        style={styles.back}
        hitSlop={12}
        accessibilityLabel="Back"
      >
        <Ionicons name="chevron-back" size={26} color={Colors.text} />
      </Pressable>

      <Text style={styles.title}>QR code</Text>
      <Text style={styles.sub}>
        One use, then it changes. Both already Known → either of you finishes. Otherwise you confirm
        after they redeem.
      </Text>

      <View style={styles.card}>
        <View style={styles.qrFrame}>
          {invite?.token ? (
            <QRCode
              value={invite.token}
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
            ? 'Copy or type this code on their Enter field.'
            : 'Sign in required to mint a code.'}
        </Text>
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
        autoCorrect={false}
        maxLength={32}
        style={styles.input}
      />
      <PrimaryButton
        title={busy ? 'Adding…' : 'Add'}
        onPress={() => void redeem(entered.trim())}
        disabled={busy || !entered.trim()}
      />
    </KeyboardScreen>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.bg },
  back: { flexDirection: 'row', alignItems: 'center', marginBottom: 16 },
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
