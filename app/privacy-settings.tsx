import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, Share, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { Card, PrimaryButton, ToggleRow } from '@/components/ui';
import { Colors, Spacing } from '@/constants/theme';
import { useApp } from '@/context/AppContext';
import { api, apiEnabled } from '@/lib/api';
import { getApiToken } from '@/lib/circleAuth';
import { appJoinUrl, pulseLinkShareMessage } from '@/lib/joinUrl';
import { TiltSlider } from '@/components/TiltSlider';

export default function PrivacySettings() {
  const { privacy, togglePrivacy, privacySaving, privacyError, showToast } = useApp();
  const router = useRouter();
  const [ownTopics, setOwnTopics] = useState(false);

  useEffect(() => {
    if (!apiEnabled) return;
    let cancelled = false;
    void (async () => {
      const token = await getApiToken();
      if (!token) return;
      const res = await api.customTopics(token);
      if (!cancelled && res.ok) setOwnTopics(res.enabled);
    })();
    return () => {
      cancelled = true;
    };
  }, []);
  const [link, setLink] = useState<{
    token: string;
    used: number;
    limit: number;
    spent?: boolean;
  } | null>(null);
  const [linkBusy, setLinkBusy] = useState(false);
  const [seats, setSeats] = useState(5);

  const applyLink = useCallback(
    (res: {
      ok: boolean;
      token?: string | null;
      used?: number;
      limit?: number;
      spent?: boolean;
    }) => {
      if (!res.ok) return;
      const limit = res.limit || 5;
      const used = res.used || 0;
      const token = res.token || null;
      const spent = res.spent === true || !token || used >= limit;
      setLink({
        token: token || '',
        used: spent && !token ? limit : used,
        limit,
        spent,
      });
    },
    []
  );

  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (!privacy.allowPulseLink || !apiEnabled || privacySaving) {
        if (!cancelled && !privacy.allowPulseLink) setLink(null);
        return;
      }
      const token = await getApiToken();
      if (!token || cancelled) return;
      const res = await api.pulseLink(token);
      if (cancelled) return;
      applyLink(res);
    })();
    return () => {
      cancelled = true;
    };
  }, [privacy.allowPulseLink, privacySaving, applyLink]);

  const remintLink = async () => {
    if (!apiEnabled) return;
    setLinkBusy(true);
    try {
      const token = await getApiToken();
      if (!token) return;
      const res = await api.remintPulseLink(token, seats);
      if (!res.ok) {
        showToast(res.error || 'Couldn’t create a link.', { tone: 'error' });
        return;
      }
      applyLink(res);
      showToast(`Link ready for ${seats} ${seats === 1 ? 'person' : 'people'}`, { tone: 'warm' });
    } finally {
      setLinkBusy(false);
    }
  };

  const shareLink = async () => {
    if (!link?.token || link.spent) {
      showToast('This link is full. Generate a new one.', { tone: 'warm' });
      return;
    }
    try {
      await Share.share({ message: pulseLinkShareMessage(link.token) });
    } catch {
      showToast('Could not open the share sheet.', { tone: 'error' });
    }
  };

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={{ padding: Spacing.lg, paddingBottom: 40 }}
    >
      {(privacySaving || privacyError) && (
        <View style={styles.statusRow}>
          {privacySaving ? <ActivityIndicator size="small" color={Colors.accent} /> : null}
          <Text style={[styles.statusText, privacyError ? styles.statusError : null]}>
            {privacyError || 'Saving…'}
          </Text>
        </View>
      )}
      <Card>
        <ToggleRow
          label="Show profession"
          description="Friends of friends can see your role when this is on."
          value={privacy.showProfession}
          onToggle={() => togglePrivacy('showProfession')}
        />
        <ToggleRow
          label="Show location"
          description="Friends of friends can see your place when this is on."
          value={privacy.showLocation}
          onToggle={() => togglePrivacy('showLocation')}
        />
        <ToggleRow
          label="Show interests"
          value={privacy.showInterests}
          onToggle={() => togglePrivacy('showInterests')}
        />
        <ToggleRow
          label="Appear to friends of friends"
          description="Turn this off and people two steps away will not see you."
          value={privacy.allowFoFDiscovery}
          onToggle={() => togglePrivacy('allowFoFDiscovery')}
        />
        <ToggleRow
          label="Hide name & photo from 2nds"
          description="Friends of friends see a ? avatar. Profession and place stay unless you hide those."
          value={privacy.ghostToSecond}
          onToggle={() => togglePrivacy('ghostToSecond')}
        />
        <ToggleRow
          label="Allow intro requests"
          description="People can ask to be introduced to you."
          value={privacy.allowIntroRequests}
          onToggle={() => togglePrivacy('allowIntroRequests')}
        />
        <ToggleRow
          label="Make introductions"
          description="People can ask you to introduce them to someone."
          value={privacy.allowMakeIntros}
          onToggle={() => togglePrivacy('allowMakeIntros')}
        />
        <ToggleRow
          label="Allow Circle Pulse"
          value={privacy.allowWrites}
          onToggle={() => togglePrivacy('allowWrites')}
        />
        <ToggleRow
          label="Pulse from a link"
          description="People can message you without an intro."
          value={privacy.allowPulseLink}
          onToggle={() => togglePrivacy('allowPulseLink')}
        />
        <ToggleRow
          label="Share work details"
          description="Friends of friends can see your company when this is on."
          value={privacy.shareProfessionalConnections}
          onToggle={() => togglePrivacy('shareProfessionalConnections')}
        />
      </Card>
      {ownTopics && privacy.allowWrites ? (
        <Pressable
          onPress={() => router.push('/open-to-topics')}
          style={styles.topicsRow}
          accessibilityRole="button"
          accessibilityLabel="Your Pulse topics"
        >
          <Ionicons name="pulse-outline" size={18} color={Colors.accent} />
          <View style={styles.topicsCopy}>
            <Text style={styles.topicsTitle}>Your Pulse topics</Text>
            <Text style={styles.topicsHint}>Your own words for what people can write about</Text>
          </View>
          <Ionicons name="chevron-forward" size={16} color={Colors.textMuted} />
        </Pressable>
      ) : null}
      {privacy.allowPulseLink ? (
        <View style={styles.linkBox}>
          {(privacySaving || linkBusy) && !link ? (
            <ActivityIndicator size="small" color={Colors.accent} />
          ) : null}
          {link ? (
            <>
              <Text style={styles.linkLabel}>Your Pulse link</Text>
              <Text
                selectable={!link.spent}
                style={[styles.linkUrl, link.spent && styles.linkUrlSpent]}
              >
                {link.spent ? 'Link full' : appJoinUrl(link.token)}
              </Text>
              <Text style={styles.linkMeta}>
                {link.used} of {link.limit} used
              </Text>
              {!link.spent ? (
                <PrimaryButton
                  title="Share Pulse link"
                  onPress={() => void shareLink()}
                  disabled={linkBusy}
                />
              ) : null}
            </>
          ) : null}
          <View style={styles.seatHead}>
            <Text style={styles.linkLabel}>People per link</Text>
            <Text style={styles.seatValue}>{seats}</Text>
          </View>
          <TiltSlider
            value={seats}
            onChange={setSeats}
            disabled={linkBusy || privacySaving}
            accessibilityLabel="People per Pulse link"
          />
          <Pressable
            onPress={() => void remintLink()}
            style={styles.refresh}
            disabled={linkBusy}
          >
            <Text style={[styles.refreshText, styles.refreshTextGlow]}>
              {linkBusy ? 'Generating…' : link?.token && !link.spent ? 'Generate new link' : 'Generate link'}
            </Text>
          </Pressable>
        </View>
      ) : null}
      <Text style={styles.hint}>
        Hide name & photo keeps you private to friends of friends. After an intro is accepted, they
        see your real identity so they can write you. A Pulse link lets people message without
        Circle or an intro, and still checks the topics you have open.
      </Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.bg },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 12,
  },
  statusText: { color: Colors.textSecondary, fontSize: 13 },
  statusError: { color: '#F87171' },
  hint: {
    color: Colors.textMuted,
    fontSize: 13,
    lineHeight: 19,
    marginTop: 14,
    paddingHorizontal: 4,
  },
  topicsRow: {
    marginTop: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14,
    borderRadius: 16,
    backgroundColor: Colors.bgCard,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Colors.borderStrong,
  },
  topicsCopy: { flex: 1 },
  topicsTitle: { color: Colors.text, fontSize: 15, fontWeight: '600' },
  topicsHint: { color: Colors.textMuted, fontSize: 12, marginTop: 2 },
  linkBox: {
    marginTop: 16,
    gap: 10,
  },
  linkLabel: {
    color: Colors.textMuted,
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.4,
    textTransform: 'uppercase',
  },
  linkUrl: {
    color: Colors.accent,
    fontSize: 15,
    fontWeight: '700',
  },
  linkUrlSpent: {
    color: Colors.textMuted,
    fontWeight: '600',
  },
  linkMeta: {
    color: Colors.textSecondary,
    fontSize: 13,
  },
  refresh: {
    alignSelf: 'flex-start',
    paddingVertical: 4,
  },
  seatHead: {
    marginTop: 8,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  seatValue: {
    color: Colors.accent,
    fontWeight: '700',
    fontSize: 14,
  },
  refreshText: {
    color: Colors.textMuted,
    fontWeight: '700',
    fontSize: 13,
  },
  refreshTextGlow: {
    color: Colors.accent,
  },
});
