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
          label="Share work details"
          description="Friends of friends can see your company when this is on."
          value={privacy.shareProfessionalConnections}
          onToggle={() => togglePrivacy('shareProfessionalConnections')}
        />
      </Card>
      <Text style={styles.hint}>
        Hide name & photo keeps you private to friends of friends. After an intro is accepted, they
        see your real identity so they can write you.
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
