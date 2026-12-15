import React from 'react';
import { ScrollView, StyleSheet, Text } from 'react-native';
import { Card, ToggleRow } from '@/components/ui';
import { Colors, Spacing } from '@/constants/theme';
import { useApp } from '@/context/AppContext';

export default function NotificationSettings() {
  const { notificationSettings, toggleNotificationSetting } = useApp();

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={{ padding: Spacing.lg, paddingBottom: 40 }}
    >
      <Card>
        <ToggleRow
          label="New connections"
          value={notificationSettings.newConnections}
          onToggle={() => toggleNotificationSetting('newConnections')}
        />
        <ToggleRow
          label="Introductions"
          value={notificationSettings.intros}
          onToggle={() => toggleNotificationSetting('intros')}
        />
        <ToggleRow
          label="Circle Pulse"
          value={notificationSettings.notes}
          onToggle={() => toggleNotificationSetting('notes')}
        />
      </Card>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.bg },
});
