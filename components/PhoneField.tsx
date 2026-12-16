import React, { useMemo, useState } from 'react';
import {
  FlatList,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  type StyleProp,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Colors, Fonts, Radii } from '@/constants/theme';
import { formatNationalNumber, parsePhoneValue, phoneDigits } from '@/lib/phoneFormat';
import {
  DEFAULT_PHONE_COUNTRY,
  countryByIso,
  searchCountries,
  type PhoneCountry,
} from '@/lib/phoneCountries';

type Props = {
  value: string;
  onChange: (e164: string) => void;
  placeholder?: string;
  style?: StyleProp<ViewStyle>;
  inputStyle?: StyleProp<TextStyle>;
};

/** Country code + national number. Emits E.164, including +91 for India. */
export function PhoneField({ value, onChange, placeholder, style, inputStyle }: Props) {
  const parsed = parsePhoneValue(value, DEFAULT_PHONE_COUNTRY.iso);
  const [pickedIso, setPickedIso] = useState(DEFAULT_PHONE_COUNTRY.iso);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const country = value.trim().startsWith('+') ? parsed.country : countryByIso(pickedIso);
  const national = value.trim().startsWith('+')
    ? parsed.national
    : phoneDigits(value).slice(0, country.max);
  const countries = useMemo(() => searchCountries(query), [query]);

  const publish = (nextCountry: PhoneCountry, nextNational: string) => {
    const digits = phoneDigits(nextNational).slice(0, nextCountry.max);
    setPickedIso(nextCountry.iso);
    onChange(digits ? `+${nextCountry.dial}${digits}` : '');
  };

  return (
    <View style={[styles.wrap, style]}>
      <Pressable
        onPress={() => {
          setQuery('');
          setOpen(true);
        }}
        style={styles.countryBtn}
        accessibilityRole="button"
        accessibilityLabel={`Country code ${country.name} +${country.dial}`}
      >
        <Text style={styles.flag}>{country.flag}</Text>
        <Text style={styles.dial}>+{country.dial}</Text>
        <Ionicons name="chevron-down" size={14} color={Colors.textMuted} />
      </Pressable>
      <TextInput
        value={formatNationalNumber(country, national)}
        onChangeText={(text) => {
          const trimmed = text.trim();
          if (trimmed.startsWith('+') || trimmed.startsWith('00')) {
            const typed = parsePhoneValue(
              trimmed.startsWith('00') ? `+${phoneDigits(trimmed).slice(2)}` : trimmed,
              country.iso
            );
            publish(typed.country, typed.national);
            return;
          }
          let digits = phoneDigits(text);
          if (country.dial === '91' && digits.startsWith('0')) digits = digits.slice(1);
          publish(country, digits);
        }}
        placeholder={placeholder || (country.iso === 'IN' ? '98765 43210' : '(555) 000-0000')}
        placeholderTextColor={Colors.textMuted}
        keyboardType="phone-pad"
        autoComplete="tel"
        textContentType="telephoneNumber"
        style={[styles.input, inputStyle]}
      />

      <Modal visible={open} animationType="fade" transparent onRequestClose={() => setOpen(false)}>
        <Pressable style={styles.backdrop} onPress={() => setOpen(false)}>
          <Pressable style={styles.sheet} onPress={() => undefined}>
            <Text style={styles.sheetTitle}>Country code</Text>
            <TextInput
              value={query}
              onChangeText={setQuery}
              placeholder="Search country or code"
              placeholderTextColor={Colors.textMuted}
              autoCapitalize="none"
              autoCorrect={false}
              style={styles.search}
            />
            <FlatList
              data={countries}
              keyExtractor={(item) => item.iso}
              keyboardShouldPersistTaps="handled"
              style={styles.list}
              renderItem={({ item }) => {
                const on = item.iso === country.iso;
                return (
                  <Pressable
                    onPress={() => {
                      publish(item, national);
                      setOpen(false);
                    }}
                    style={[styles.row, on && styles.rowOn]}
                  >
                    <Text style={styles.rowFlag}>{item.flag}</Text>
                    <Text style={styles.rowName}>{item.name}</Text>
                    <Text style={styles.rowDial}>+{item.dial}</Text>
                  </Pressable>
                );
              }}
            />
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    alignSelf: 'stretch',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  countryBtn: {
    height: 48,
    paddingHorizontal: 10,
    borderRadius: Radii.md,
    borderWidth: 1,
    borderColor: 'rgba(214,180,119,0.22)',
    backgroundColor: 'rgba(244,240,232,0.04)',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  flag: { fontSize: 16 },
  dial: {
    color: Colors.text,
    fontFamily: Fonts.sansSemi,
    fontSize: 15,
  },
  input: {
    flex: 1,
    minWidth: 0,
    height: 48,
    borderRadius: Radii.md,
    borderWidth: 1,
    borderColor: 'rgba(214,180,119,0.22)',
    backgroundColor: 'rgba(244,240,232,0.04)',
    color: Colors.text,
    paddingHorizontal: 12,
    fontSize: 16,
    letterSpacing: 0.3,
  },
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.55)',
    justifyContent: 'flex-end',
  },
  sheet: {
    maxHeight: '72%',
    backgroundColor: '#161310',
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: 24,
  },
  sheetTitle: {
    color: Colors.text,
    fontFamily: Fonts.sansSemi,
    fontSize: 16,
    marginBottom: 10,
  },
  search: {
    height: 44,
    borderRadius: Radii.md,
    borderWidth: 1,
    borderColor: 'rgba(214,180,119,0.22)',
    color: Colors.text,
    paddingHorizontal: 12,
    marginBottom: 8,
  },
  list: { flexGrow: 0 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 12,
    paddingHorizontal: 6,
    borderRadius: Radii.md,
  },
  rowOn: { backgroundColor: 'rgba(214,180,119,0.12)' },
  rowFlag: { fontSize: 18, width: 28 },
  rowName: { flex: 1, color: Colors.text, fontSize: 15 },
  rowDial: { color: Colors.textSecondary, fontFamily: Fonts.sansSemi, fontSize: 14 },
});
