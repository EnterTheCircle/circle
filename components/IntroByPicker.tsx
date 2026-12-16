import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Person, getPerson, isIdentityHidden } from '@/constants/mockData';
import { Colors, Radii } from '@/constants/theme';
import { eligibleIntroBridges } from '@/lib/introGate';

export function bridgeFirstName(bridge?: { id?: string; name?: string }) {
  if (!bridge) return 'mutual';
  const live = bridge.id ? getPerson(bridge.id) : undefined;
  return live?.firstName || (bridge.name || '').split(/\s+/)[0] || 'mutual';
}

export function IntroByPicker({
  person,
  preferBridgeId,
  onRequest,
  onDisabledPress,
  variant = 'ghost',
  disabled,
  compact,
}: {
  person: Person;
  preferBridgeId?: string;
  onRequest: (bridge?: { id: string; name: string }) => void;
  /** Fired when the control is dimmed (e.g. ask already in flight). */
  onDisabledPress?: () => void;
  variant?: 'primary' | 'ghost';
  disabled?: boolean;
  /** Short Discover-style pill: “Ask for intro”. */
  compact?: boolean;
}) {
  const first = isIdentityHidden(person)
    ? 'them'
    : person.firstName || person.name.split(/\s+/)[0] || 'them';
  const bridges = useMemo(
    () => eligibleIntroBridges(person, preferBridgeId),
    [person, preferBridgeId]
  );
  const defaultBridge =
    bridges.find((b) => b.id && b.id === preferBridgeId) ||
    bridges.find((b) => b.id && b.id === person.viaId) ||
    bridges[0];
  const bridgeKey = `${person.id}|${person.viaId || ''}|${preferBridgeId || ''}|${bridges
    .map((b) => b.id || b.name)
    .join(',')}`;
  const [bridgeSeen, setBridgeSeen] = useState(bridgeKey);
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState<{ id: string; name: string } | undefined>(defaultBridge);

  if (bridgeKey !== bridgeSeen) {
    setBridgeSeen(bridgeKey);
    setSelected(defaultBridge);
    setOpen(false);
  }

  if (!bridges.length) return null;

  const many = bridges.length > 1 && !disabled;
  const isPrimary = variant === 'primary';
  const title = compact
    ? 'Ask for intro'
    : many
      ? `Get introduced to ${first} by`
      : `Get introduced to ${first}`;

  return (
    <View style={disabled ? styles.dim : undefined}>
      <View style={styles.row}>
        <Pressable
          onPress={() => {
            if (disabled) {
              onDisabledPress?.();
              return;
            }
            onRequest(selected);
          }}
          style={[
            styles.cta,
            isPrimary ? styles.ctaPrimary : styles.ctaGhost,
            compact && styles.ctaCompact,
            disabled && styles.ctaDisabled,
            compact ? undefined : { flex: 1 },
          ]}
          accessibilityState={{ disabled: !!disabled }}
        >
          <Text
            style={[
              styles.ctaTxt,
              isPrimary ? styles.ctaTxtPrimary : styles.ctaTxtGhost,
              compact && styles.ctaTxtCompact,
              disabled && styles.ctaTxtDisabled,
            ]}
            numberOfLines={1}
          >
            {title}
          </Text>
        </Pressable>
        {many ? (
          <Pressable
            onPress={() => setOpen((v) => !v)}
            style={[styles.pick, isPrimary ? styles.ctaPrimary : styles.ctaGhost, compact && styles.ctaCompact]}
          >
            <Text
              style={[styles.pickTxt, isPrimary ? styles.ctaTxtPrimary : styles.ctaTxtGhost]}
              numberOfLines={1}
            >
              {bridgeFirstName(selected)}
            </Text>
            <Ionicons
              name={open ? 'chevron-up' : 'chevron-down'}
              size={14}
              color={isPrimary ? Colors.bg : Colors.accent}
            />
          </Pressable>
        ) : null}
      </View>
      {open
        ? bridges.map((b) => {
            const active = (selected?.id && b.id === selected.id) || b.name === selected?.name;
            return (
              <Pressable
                key={b.id || b.name}
                onPress={() => {
                  setSelected(b);
                  setOpen(false);
                }}
                style={styles.opt}
              >
                <Text style={[styles.optTxt, active && styles.optTxtOn]}>{bridgeFirstName(b)}</Text>
                {active ? <Ionicons name="checkmark" size={16} color={Colors.accent} /> : null}
              </Pressable>
            );
          })
        : null}
    </View>
  );
}

const styles = StyleSheet.create({
  dim: { opacity: 0.48 },
  row: { flexDirection: 'row', gap: 8, alignItems: 'stretch' },
  cta: {
    minHeight: 44,
    borderRadius: Radii.full,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
    borderWidth: 1.5,
  },
  ctaGhost: {
    backgroundColor: 'transparent',
    borderColor: Colors.accent,
  },
  ctaPrimary: {
    backgroundColor: Colors.accent,
    borderColor: Colors.accent,
  },
  ctaCompact: {
    minHeight: 36,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  ctaTxtCompact: { fontSize: 13 },
  ctaDisabled: {
    backgroundColor: Colors.bgElevated,
    borderColor: Colors.borderStrong,
  },
  ctaTxt: { fontSize: 14, fontWeight: '700' },
  ctaTxtGhost: { color: Colors.accent },
  ctaTxtPrimary: { color: Colors.bg },
  ctaTxtDisabled: { color: Colors.textMuted },
  pick: {
    minHeight: 44,
    minWidth: 92,
    maxWidth: 140,
    borderRadius: Radii.full,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    paddingHorizontal: 12,
    borderWidth: 1.5,
  },
  pickTxt: { fontSize: 14, fontWeight: '700', maxWidth: 88 },
  opt: {
    marginTop: 6,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: Radii.lg,
    backgroundColor: Colors.bgElevated,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  optTxt: { color: Colors.text, fontSize: 14, fontWeight: '600' },
  optTxtOn: { color: Colors.accent },
});
