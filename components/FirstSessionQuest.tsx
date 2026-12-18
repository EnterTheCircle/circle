import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Colors, Fonts, Radii } from '@/constants/theme';
import { useApp } from '@/context/AppContext';
import { ORBIT_LAYER_RING } from '@/lib/orbitVisual';

/**
 * First-session card on Orbit — Known / Circle / Pulse + add beat.
 */
export function FirstSessionQuest() {
  const { knownPeople, networkFirst, firstMutualLanded, demoMode } = useApp();

  if (demoMode || firstMutualLanded) return null;

  const hasPeople = knownPeople.length > 0 || networkFirst.length > 0;

  return (
    <View style={styles.card} pointerEvents="none">
      <Text style={styles.kicker}>How adding works</Text>
      <View style={styles.ways}>
        <WayDot color={Colors.accent} title="Known" line="Both add → Circle" />
        <WayDot color={ORBIT_LAYER_RING.circle} title="Circle" line="QR · phrase" />
        <WayDot color={Colors.cyan} title="Pulse" line="Message link" />
      </View>
      <QuestRow
        done={hasPeople}
        active={!hasPeople}
        label={hasPeople ? 'Orbit is lighting up' : 'Tap + to add your people'}
        hint={hasPeople ? 'Empty seats fade as they land' : 'Glowing + seats are waiting'}
      />
    </View>
  );
}

function WayDot({ color, title, line }: { color: string; title: string; line: string }) {
  return (
    <View style={styles.way}>
      <View style={[styles.wayDot, { borderColor: color, backgroundColor: color + '22' }]} />
      <Text style={styles.wayTitle}>{title}</Text>
      <Text style={styles.wayLine}>{line}</Text>
    </View>
  );
}

function QuestRow({
  done,
  active,
  label,
  hint,
}: {
  done: boolean;
  active: boolean;
  label: string;
  hint: string;
}) {
  return (
    <View style={[styles.row, active && !done && styles.rowActive]}>
      <View style={[styles.check, done && styles.checkOn, active && !done && styles.checkActive]}>
        {done ? <Ionicons name="checkmark" size={12} color={Colors.bg} /> : null}
      </View>
      <View style={styles.copy}>
        <Text style={[styles.label, done && styles.labelDone]}>{label}</Text>
        <Text style={styles.hint}>{hint}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    marginHorizontal: 4,
    marginBottom: 8,
    paddingHorizontal: 14,
    paddingTop: 12,
    paddingBottom: 8,
    borderRadius: Radii.lg,
    borderWidth: 1,
    borderColor: 'rgba(214,180,119,0.28)',
    backgroundColor: 'rgba(28,25,22,0.92)',
  },
  kicker: {
    color: Colors.textMuted,
    fontFamily: Fonts.sansSemi,
    fontSize: 10,
    letterSpacing: 1.4,
    textTransform: 'uppercase',
    marginBottom: 8,
  },
  ways: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 10,
  },
  way: {
    flex: 1,
    alignItems: 'center',
    gap: 3,
  },
  wayDot: {
    width: 12,
    height: 12,
    borderRadius: 6,
    borderWidth: 1.5,
    marginBottom: 2,
  },
  wayTitle: {
    color: Colors.text,
    fontFamily: Fonts.sansSemi,
    fontSize: 11,
  },
  wayLine: {
    color: Colors.textMuted,
    fontSize: 10,
    textAlign: 'center',
    lineHeight: 13,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 6,
  },
  rowActive: {
    backgroundColor: 'rgba(214,180,119,0.08)',
    marginHorizontal: -6,
    paddingHorizontal: 6,
    borderRadius: 10,
  },
  check: {
    width: 18,
    height: 18,
    borderRadius: 9,
    borderWidth: 1.5,
    borderColor: 'rgba(244,240,232,0.2)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkOn: {
    backgroundColor: Colors.accent,
    borderColor: Colors.accent,
  },
  checkActive: {
    borderColor: Colors.accent,
  },
  copy: { flex: 1, minWidth: 0 },
  label: {
    color: Colors.text,
    fontFamily: Fonts.sansSemi,
    fontSize: 13,
  },
  labelDone: { color: Colors.textMuted },
  hint: {
    color: Colors.textMuted,
    fontSize: 11,
    marginTop: 1,
  },
});
