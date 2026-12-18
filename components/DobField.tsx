import React, { useMemo, useState } from 'react';
import {
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import DateTimePicker from '@react-native-community/datetimepicker';
import { Ionicons } from '@expo/vector-icons';
import { Colors, Fonts, Radii } from '@/constants/theme';
import {
  dateFromIso,
  defaultDobPickerDate,
  formatDobDisplay,
  isoFromDate,
  maxDobDate,
  minDobDate,
} from '@/lib/dob';

type Props = {
  value: string;
  onChange: (iso: string) => void;
  label?: string;
  hint?: string;
};

/**
 * Easy DOB entry — tap to open the system date picker (spinner on iOS, dialog on Android).
 * Web uses a native date input.
 */
export function DobField({
  value,
  onChange,
  label = 'Date of birth *',
  hint = 'Private · you must be 18+',
}: Props) {
  const [open, setOpen] = useState(false);
  const min = useMemo(() => minDobDate(), []);
  const max = useMemo(() => maxDobDate(), []);
  const selected = dateFromIso(value) || defaultDobPickerDate();
  const [draft, setDraft] = useState(selected);
  const display = formatDobDisplay(value);

  const clampDate = (d: Date) =>
    d.getTime() > max.getTime() ? max : d.getTime() < min.getTime() ? min : d;

  const apply = (d: Date) => {
    onChange(isoFromDate(clampDate(d)));
  };

  const openPicker = () => {
    setDraft(selected);
    setOpen(true);
  };

  const commitDraft = () => {
    apply(draft);
    setOpen(false);
  };

  if (Platform.OS === 'web') {
    return (
      <View style={styles.wrap}>
        <Text style={styles.label}>{label}</Text>
        {/* RN Web: native date input is the easiest path */}
        <View style={styles.webField}>
          <Ionicons name="calendar-outline" size={18} color={Colors.accent} />
          {React.createElement('input', {
            type: 'date',
            value: value || '',
            min: isoFromDate(min),
            max: isoFromDate(max),
            onChange: (e: { target: { value: string } }) => {
              const v = e.target.value;
              if (v) onChange(v);
            },
            style: {
              flex: 1,
              border: 'none',
              outline: 'none',
              background: 'transparent',
              color: Colors.text,
              fontSize: 16,
              fontFamily: 'inherit',
              padding: '4px 0',
            },
          })}
        </View>
        <Text style={styles.hint}>{hint}</Text>
      </View>
    );
  }

  return (
    <View style={styles.wrap}>
      <Text style={styles.label}>{label}</Text>
      <Pressable
        onPress={openPicker}
        style={({ pressed }) => [styles.field, pressed && styles.fieldPressed]}
        accessibilityRole="button"
        accessibilityLabel={display ? `Date of birth ${display}` : 'Choose date of birth'}
      >
        <Ionicons name="calendar-outline" size={18} color={Colors.accent} />
        <Text style={[styles.fieldTxt, !display && styles.fieldPlaceholder]} numberOfLines={1}>
          {display || 'Tap to choose your birthday'}
        </Text>
        <Ionicons name="chevron-down" size={16} color={Colors.textMuted} />
      </Pressable>
      <Text style={styles.hint}>{hint}</Text>

      {Platform.OS === 'android' && open ? (
        <DateTimePicker
          value={selected}
          mode="date"
          display="default"
          onValueChange={(_event, date) => {
            setOpen(false);
            if (date) apply(date);
          }}
          onDismiss={() => setOpen(false)}
          maximumDate={max}
          minimumDate={min}
        />
      ) : null}

      {Platform.OS === 'ios' ? (
        <Modal visible={open} transparent animationType="slide" onRequestClose={() => setOpen(false)}>
          <Pressable style={styles.sheetBackdrop} onPress={() => setOpen(false)} />
          <View style={styles.sheet}>
            <View style={styles.sheetBar}>
              <Text style={styles.sheetTitle}>Date of birth</Text>
              <Pressable onPress={commitDraft} hitSlop={10} accessibilityRole="button">
                <Text style={styles.sheetDone}>Done</Text>
              </Pressable>
            </View>
            <DateTimePicker
              value={draft}
              mode="date"
              display="spinner"
              onValueChange={(_event, date) => {
                if (date) setDraft(clampDate(date));
              }}
              maximumDate={max}
              minimumDate={min}
              themeVariant="dark"
              style={styles.iosSpinner}
            />
          </View>
        </Modal>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { marginBottom: 12 },
  label: {
    color: Colors.textMuted,
    fontSize: 11,
    fontFamily: Fonts.sansSemi,
    letterSpacing: 1.2,
    textTransform: 'uppercase',
    marginBottom: 6,
  },
  field: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderWidth: 1,
    borderColor: Colors.borderStrong,
    backgroundColor: Colors.bgElevated,
    borderRadius: Radii.lg,
    paddingHorizontal: 14,
    paddingVertical: 14,
    minHeight: 48,
  },
  fieldPressed: { opacity: 0.88 },
  fieldTxt: {
    flex: 1,
    color: Colors.text,
    fontSize: 16,
    fontFamily: Fonts.sans,
  },
  fieldPlaceholder: {
    color: Colors.textMuted,
  },
  hint: {
    color: Colors.textMuted,
    fontSize: 11,
    marginTop: 6,
  },
  webField: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderWidth: 1,
    borderColor: Colors.borderStrong,
    backgroundColor: Colors.bgElevated,
    borderRadius: Radii.lg,
    paddingHorizontal: 14,
    paddingVertical: 10,
    minHeight: 48,
  },
  sheetBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.45)',
  },
  sheet: {
    backgroundColor: Colors.bgCard,
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    paddingBottom: 28,
    borderTopWidth: 1,
    borderColor: Colors.borderStrong,
  },
  sheetBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 6,
  },
  sheetTitle: {
    color: Colors.text,
    fontSize: 16,
    fontFamily: Fonts.sansSemi,
  },
  sheetDone: {
    color: Colors.accent,
    fontSize: 16,
    fontFamily: Fonts.sansSemi,
  },
  iosSpinner: {
    alignSelf: 'stretch',
    height: 196,
  },
});
