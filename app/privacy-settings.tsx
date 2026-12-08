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
      <Text style={styles.intro}>
        Discovery is relationship-based. You control what friends-of-friends can see. Changes save
        automatically to your Circle account.
      </Text>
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
          label="Show my profession"
          value={privacy.showProfession}
          onToggle={() => togglePrivacy('showProfession')}
          description="When off, people in your circle see “Private role” instead of your job title"
        />
        <ToggleRow
          label="Show my interests"
          value={privacy.showInterests}
          onToggle={() => togglePrivacy('showInterests')}
          description="When off, your interest tags are hidden from Direct and In reach"
        />
        <ToggleRow
          label="Allow friends-of-friends discovery"
          value={privacy.allowFoFDiscovery}
          onToggle={() => togglePrivacy('allowFoFDiscovery')}
          description="When off, you won’t appear in anyone’s In reach list through mutuals"
        />
        <ToggleRow
          label="Ghost mode for 2nd circle"
          value={privacy.ghostToSecond}
          onToggle={() => togglePrivacy('ghostToSecond')}
          description="Friends-of-friends see you as Confidential — not your name or photo"
        />
        <ToggleRow
          label="Allow introduction requests"
          value={privacy.allowIntroRequests}
          onToggle={() => togglePrivacy('allowIntroRequests')}
          description="When off, others can’t ask you to make an intro"
        />
        <ToggleRow
          label="Share new professional connections with my circle"
          value={privacy.shareProfessionalConnections}
          onToggle={() => togglePrivacy('shareProfessionalConnections')}
          description="Opt-in only — never broadcasted by default"
        />
      </Card>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.bg },
  intro: { color: Colors.textSecondary, marginBottom: 16, lineHeight: 20 },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 12,
  },
  statusText: { color: Colors.textSecondary, fontSize: 13 },
  statusError: { color: '#F87171' },
});
