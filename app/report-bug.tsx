import React, { useMemo, useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import Constants from 'expo-constants';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Colors, Fonts, Radii, Spacing } from '@/constants/theme';
import { useApp } from '@/context/AppContext';
import { api } from '@/lib/api';
import { getApiToken } from '@/lib/circleAuth';

const BODY_MAX = 800;
const TITLE_MAX = 80;

export default function ReportBugScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { showToast, demoMode } = useApp();
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [busy, setBusy] = useState(false);

  const meta = useMemo(() => {
    const expoConfig = Constants.expoConfig;
    return {
      platform: Platform.OS,
      appVersion: String(expoConfig?.version || Constants.nativeAppVersion || ''),
      buildId: String(
        Constants.nativeBuildVersion ||
          (expoConfig as { ios?: { buildNumber?: string } })?.ios?.buildNumber ||
          ''
      ),
      deviceMeta: {
        sdk: Constants.expoConfig?.sdkVersion || null,
        runtime: Constants.executionEnvironment || null,
      },
    };
  }, []);

  const submit = async () => {
    const text = body.trim();
    if (text.length < 8) {
      showToast('Add a short description of what went wrong');
      return;
    }
    if (demoMode) {
      showToast('Sign in to send a bug report');
      return;
    }
    setBusy(true);
    try {
      const token = await getApiToken();
      if (!token) {
        showToast('Sign in to send a bug report');
        return;
      }
      const res = await api.reportBug(token, {
        title: title.trim(),
        body: text,
        screen: 'profile',
        platform: meta.platform,
        appVersion: meta.appVersion,
        buildId: meta.buildId,
        deviceMeta: meta.deviceMeta,
      });
      if (!res.ok) {
        showToast(res.error || 'Could not send report');
        return;
      }
      showToast('Thanks — we got your report');
      router.back();
    } finally {
      setBusy(false);
    }
  };

  return (
    <KeyboardAvoidingView
      style={styles.screen}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView
        contentContainerStyle={[styles.content, { paddingBottom: Math.max(insets.bottom, 16) + 24 }]}
        keyboardShouldPersistTaps="handled"
      >
        <Text style={styles.kicker}>Help us improve</Text>
        <Text style={styles.title}>Report a bug</Text>
        <Text style={styles.sub}>
          What broke, where you were, and what you expected. We’ll review it in Ops.
        </Text>

        <Text style={styles.label}>Short title (optional)</Text>
        <TextInput
          value={title}
          onChangeText={(t) => setTitle(t.slice(0, TITLE_MAX))}
          placeholder="e.g. Pulse keyboard covers Open"
          placeholderTextColor={Colors.textMuted}
          style={styles.input}
          maxLength={TITLE_MAX}
          editable={!busy}
        />

        <Text style={styles.label}>What happened</Text>
        <TextInput
          value={body}
          onChangeText={(t) => setBody(t.slice(0, BODY_MAX))}
          placeholder="Steps, what you saw, what you expected…"
          placeholderTextColor={Colors.textMuted}
          style={[styles.input, styles.bodyInput]}
          multiline
          textAlignVertical="top"
          maxLength={BODY_MAX}
          editable={!busy}
        />
        <Text style={styles.count}>
          {body.length}/{BODY_MAX}
        </Text>

        <Text style={styles.meta}>
          {meta.platform}
          {meta.appVersion ? ` · v${meta.appVersion}` : ''}
          {meta.buildId ? ` · build ${meta.buildId}` : ''}
        </Text>

        <Pressable
          onPress={() => void submit()}
          disabled={busy || body.trim().length < 8}
          style={({ pressed }) => [
            styles.primary,
            pressed && { opacity: 0.88 },
            (busy || body.trim().length < 8) && { opacity: 0.55 },
          ]}
        >
          <Text style={styles.primaryTxt}>{busy ? 'Sending…' : 'Send report'}</Text>
        </Pressable>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.bg },
  content: { padding: Spacing.lg, gap: 10 },
  kicker: {
    color: Colors.accent,
    fontFamily: Fonts.sansSemi,
    fontSize: 11,
    letterSpacing: 1,
    textTransform: 'uppercase',
  },
  title: {
    color: Colors.text,
    fontFamily: Fonts.sansSemi,
    fontSize: 26,
    letterSpacing: -0.4,
  },
  sub: {
    color: Colors.textSecondary,
    fontFamily: Fonts.sans,
    fontSize: 14,
    lineHeight: 20,
    marginBottom: 8,
  },
  label: {
    color: Colors.textMuted,
    fontFamily: Fonts.sansSemi,
    fontSize: 11,
    letterSpacing: 0.4,
    textTransform: 'uppercase',
    marginTop: 6,
  },
  input: {
    borderWidth: 1,
    borderColor: Colors.borderStrong,
    backgroundColor: Colors.bgElevated,
    borderRadius: Radii.md,
    paddingHorizontal: 12,
    paddingVertical: 12,
    color: Colors.text,
    fontFamily: Fonts.sans,
    fontSize: 15,
  },
  bodyInput: { minHeight: 140 },
  count: {
    color: Colors.textMuted,
    fontSize: 11,
    fontFamily: Fonts.sansMedium,
    textAlign: 'right',
    marginTop: -4,
  },
  meta: {
    color: Colors.textMuted,
    fontSize: 12,
    fontFamily: Fonts.sans,
    marginTop: 4,
  },
  primary: {
    marginTop: 12,
    backgroundColor: Colors.accent,
    borderRadius: Radii.full,
    paddingVertical: 14,
    alignItems: 'center',
  },
  primaryTxt: {
    color: Colors.bg,
    fontFamily: Fonts.sansBold,
    fontSize: 15,
  },
});
