import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Logo } from '@/components/Logo';
import { Typography } from '@/constants/theme';

/** Shared top-left brand + title row so every tab lines up identically. */
export function TabHeader({ title, right }: { title: string; right?: React.ReactNode }) {
  return (
    <View style={styles.row}>
      <Logo size={28} markOnly />
      <Text style={styles.title} numberOfLines={1}>
        {title}
      </Text>
      <View style={styles.spacer} />
      {right}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    height: 40,
    marginBottom: 14,
  },
  title: { ...Typography.title },
  spacer: { flex: 1 },
});
