import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleProp,
  StyleSheet,
  Text,
  TextInput,
  TextStyle,
  View,
  ViewStyle,
} from 'react-native';
import { Colors, Radii } from '@/constants/theme';
import { filterUsLocations, isKnownUsLocation } from '@/lib/usLocations';

type Props = {
  value: string;
  onChange: (next: string) => void;
  label?: string;
  placeholder?: string;
  style?: StyleProp<ViewStyle>;
  inputStyle?: StyleProp<TextStyle>;
  hideLabel?: boolean;
};

/** US-only city/state typeahead. */
export function LocationPicker({
  value,
  onChange,
  label = 'Location',
  placeholder = 'City or state',
  style,
  inputStyle,
  hideLabel,
}: Props) {
  const [query, setQuery] = useState(value);
  const [open, setOpen] = useState(false);
  const [focused, setFocused] = useState(false);
  const picking = useRef(false);

  useEffect(() => {
    if (!focused) setQuery(value);
  }, [value, focused]);

  const suggestions = useMemo(() => {
    if (!open) return [];
    return filterUsLocations(query, 10);
  }, [open, query]);

  const commit = (labelText: string) => {
    picking.current = true;
    setQuery(labelText);
    onChange(labelText);
    setOpen(false);
    setFocused(false);
    requestAnimationFrame(() => {
      picking.current = false;
    });
  };

  const tryCommitQuery = (raw: string) => {
    const t = raw.trim();
    if (!t) {
      onChange('');
      setQuery('');
      return;
    }
    if (isKnownUsLocation(t)) {
      commit(t);
      return;
    }
    const hit = filterUsLocations(t, 1)[0];
    if (hit && hit.toLowerCase() === t.toLowerCase()) {
      commit(hit);
      return;
    }
    // Prefer first strong suggestion over wiping a typed city on Save/blur.
    const suggest = filterUsLocations(t, 1)[0];
    if (suggest && suggest.toLowerCase().startsWith(t.toLowerCase()) && t.length >= 3) {
      commit(suggest);
      return;
    }
    // Keep last committed selection
    setQuery(value);
  };

  return (
    <View style={[styles.wrap, style, open && suggestions.length ? styles.wrapOpen : null]}>
      {!hideLabel ? <Text style={styles.label}>{label}</Text> : null}
      <TextInput
        value={query}
        onChangeText={(t) => {
          const next = t.slice(0, 48);
          setQuery(next);
          setOpen(true);
          // Keep parent in sync while typing so Save doesn’t race an empty value.
          // Validation still requires a known US city/state.
          onChange(next);
        }}
        onFocus={() => {
          setFocused(true);
          setOpen(true);
        }}
        onBlur={() => {
          setTimeout(() => {
            if (picking.current) return;
            setFocused(false);
            setOpen(false);
            tryCommitQuery(query);
          }, 180);
        }}
        placeholder={placeholder}
        placeholderTextColor={Colors.textMuted}
        style={[styles.input, inputStyle]}
        autoCapitalize="words"
        autoCorrect={false}
        autoComplete="postal-address-locality"
        textContentType="addressCity"
        maxLength={48}
      />
      {open && suggestions.length > 0 ? (
        <View style={styles.dropdown}>
          {/* ScrollView (not FlatList) — this picker lives inside KeyboardScreen's ScrollView */}
          <ScrollView
            keyboardShouldPersistTaps="handled"
            nestedScrollEnabled
            style={styles.list}
          >
            {suggestions.map((item) => (
              <Pressable
                key={item}
                onPress={() => commit(item)}
                style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
              >
                <Text style={styles.rowTxt} numberOfLines={1}>
                  {item}
                </Text>
              </Pressable>
            ))}
          </ScrollView>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    marginBottom: 12,
    zIndex: 1,
  },
  wrapOpen: {
    zIndex: 40,
    elevation: 40,
  },
  label: {
    color: Colors.textMuted,
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1.2,
    textTransform: 'uppercase',
    marginBottom: 6,
  },
  input: {
    borderWidth: 1,
    borderColor: Colors.borderStrong,
    backgroundColor: Colors.bgElevated,
    borderRadius: Radii.lg,
    paddingHorizontal: 14,
    paddingVertical: 12,
    color: Colors.text,
    fontSize: 15,
  },
  dropdown: {
    marginTop: 4,
    borderWidth: 1,
    borderColor: Colors.borderStrong,
    backgroundColor: Colors.bgCard,
    borderRadius: Radii.lg,
    overflow: 'hidden',
    maxHeight: 220,
  },
  list: {
    maxHeight: 220,
  },
  row: {
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Colors.border,
  },
  rowPressed: {
    backgroundColor: Colors.accentSoft,
  },
  rowTxt: {
    color: Colors.text,
    fontSize: 15,
  },
});
