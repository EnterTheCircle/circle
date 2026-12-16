import React from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Card, ToggleRow } from '@/components/ui';
import { Colors, Spacing } from '@/constants/theme';
import { useApp } from '@/context/AppContext';

export default function NotificationSettings() {
  const { notificationSettings, toggleNotificationSetting, notificationSaving, notificationError } =
    useApp();

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={{ padding: Spacing.lg, paddingBottom: 40 }}
    >
      {(notificationSaving || notificationError) && (
        <View style={styles.statusRow}>
          {notificationSaving ? <ActivityIndicator size="small" color={Colors.accent} /> : null}
          <Text style={[styles.statusText, notificationError ? styles.statusError : null]}>
            {notificationError || 'Saving…'}
          </Text>
        </View>
      )}
      <Card>
        <ToggleRow
          label="New connections"
          description="Circle adds, Known matches, and confirm requests."
          value={notificationSettings.newConnections}
          onToggle={() => toggleNotificationSetting('newConnections')}
        />
        <ToggleRow
          label="Introductions"
          description="Asks to introduce someone, and intro updates."
          value={notificationSettings.intros}
          onToggle={() => toggleNotificationSetting('intros')}
        />
        <ToggleRow
          label="Circle Pulse"
          description="New Pulse messages."
          value={notificationSettings.notes}
          onToggle={() => toggleNotificationSetting('notes')}
        />
      </Card>
      <Text style={styles.hint}>
        These control banners and lock-screen alerts. Updates still appear in the bell inbox.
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
