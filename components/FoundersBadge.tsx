import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Colors, Fonts, Radii } from '@/constants/theme';

/** Visual-only mark — never spells the person's name as "Founder". */
export function FoundersBadge({ compact = false }: { compact?: boolean }) {
  return (
    <View style={[styles.badge, compact && styles.badgeCompact]}>
      <View style={styles.dot} />
      <Text style={[styles.txt, compact && styles.txtCompact]}>Founder’s Badge</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    alignSelf: 'flex-start',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: Radii.full,
    backgroundColor: Colors.accentSoft,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(214,180,119,0.45)',
  },
  badgeCompact: {
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: Colors.accent,
  },
  txt: {
    color: Colors.accent,
    fontFamily: Fonts.sansSemi,
    fontSize: 11,
    letterSpacing: 0.3,
  },
  txtCompact: {
    fontSize: 10,
  },
});
