import React from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Card, ToggleRow } from '@/components/ui';
import { Colors, Spacing } from '@/constants/theme';
import { useApp } from '@/context/AppContext';

export default function PrivacySettings() {
  const { privacy, togglePrivacy, privacySaving, privacyError } = useApp();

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
          value={privacy.showProfession}
          onToggle={() => togglePrivacy('showProfession')}
        />
        <ToggleRow
          label="Show interests"
          value={privacy.showInterests}
          onToggle={() => togglePrivacy('showInterests')}
        />
        <ToggleRow
          label="Appear to friends of friends"
          value={privacy.allowFoFDiscovery}
          onToggle={() => togglePrivacy('allowFoFDiscovery')}
        />
        <ToggleRow
          label="Hide name & photo from 2nds"
          value={privacy.ghostToSecond}
          onToggle={() => togglePrivacy('ghostToSecond')}
        />
        <ToggleRow
          label="Allow intro requests"
          value={privacy.allowIntroRequests}
          onToggle={() => togglePrivacy('allowIntroRequests')}
        />
        <ToggleRow
          label="Allow Circle Notes"
          value={privacy.allowWrites}
          onToggle={() => togglePrivacy('allowWrites')}
        />
        <ToggleRow
          label="Share new work connections"
          value={privacy.shareProfessionalConnections}
          onToggle={() => togglePrivacy('shareProfessionalConnections')}
        />
      </Card>
      <Text style={styles.hint}>
        Hide name & photo shows friends of friends a ? avatar with your profession and place only.
        After an intro is accepted, they see your real identity so they can write you.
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
});
