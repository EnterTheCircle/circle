import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Person, getPerson, isIdentityHidden, personBridges } from '@/constants/mockData';
import { Colors, Radii } from '@/constants/theme';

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
}: {
  person: Person;
  preferBridgeId?: string;
  onRequest: (bridge?: { id: string; name: string }) => void;
  /** Fired when the control is dimmed (e.g. ask already in flight). */
  onDisabledPress?: () => void;
  variant?: 'primary' | 'ghost';
  disabled?: boolean;
}) {
  const first = isIdentityHidden(person)
    ? 'them'
    : person.firstName || person.name.split(/\s+/)[0] || 'them';
  const bridges = useMemo(() => {
    const list = personBridges(person);
    // Viewing from a member’s orbit — prefer that person as the bridge even if
    // the profile payload only has a via name.
    if (preferBridgeId && !list.some((b) => b.id === preferBridgeId)) {
      const live = getPerson(preferBridgeId);
      if (live) return [{ id: live.id, name: live.name }, ...list];
      // Prefer-bridge id known but not in live registry yet (drilled orbit).
      return [{ id: preferBridgeId, name: 'Mutual' }, ...list];
    }
    return list;
  }, [person, preferBridgeId]);
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState<{ id: string; name: string } | undefined>(undefined);

  useEffect(() => {
    const next =
      bridges.find((b) => b.id && b.id === preferBridgeId) ||
      bridges.find((b) => b.id && b.id === person.viaId) ||
      bridges[0];
    setSelected(next);
    setOpen(false);
  }, [person.id, person.viaId, preferBridgeId, bridges]);

  const many = bridges.length > 1 && !disabled;
  const isPrimary = variant === 'primary';
  const title = many ? `Get introduced to ${first} by` : `Get introduced to ${first}`;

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
            disabled && styles.ctaDisabled,
            { flex: 1 },
          ]}
          accessibilityState={{ disabled: !!disabled }}
        >
          <Text
            style={[
              styles.ctaTxt,
              isPrimary ? styles.ctaTxtPrimary : styles.ctaTxtGhost,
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
            style={[styles.pick, isPrimary ? styles.ctaPrimary : styles.ctaGhost]}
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
              color={isPrimary ? Colors.text : Colors.accent}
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
    borderWidth: 1,
  },
  ctaGhost: {
    backgroundColor: 'transparent',
    borderColor: Colors.borderStrong,
  },
  ctaPrimary: {
    backgroundColor: Colors.accentStrong,
    borderColor: 'transparent',
  },
  ctaDisabled: {
    backgroundColor: Colors.bgElevated,
    borderColor: Colors.borderStrong,
  },
  ctaTxt: { fontSize: 14, fontWeight: '700' },
  ctaTxtGhost: { color: Colors.textSecondary },
  ctaTxtPrimary: { color: Colors.text },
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
    borderWidth: 1,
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
