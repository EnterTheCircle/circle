import React, { useEffect, useRef } from 'react';
import {
  Platform,
  StyleSheet,
  TextInput,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { Colors, Fonts, Radii } from '@/constants/theme';

/**
 * Six (or N) individual digit boxes for OTP entry — auto-advance, backspace, paste.
 */
export function OtpDigitBoxes({
  length,
  value,
  onChange,
  autoFocus,
  style,
  onComplete,
}: {
  length: number;
  value: string;
  onChange: (next: string) => void;
  autoFocus?: boolean;
  style?: StyleProp<ViewStyle>;
  onComplete?: (code: string) => void;
}) {
  const refs = useRef<(React.ElementRef<typeof TextInput> | null)[]>([]);
  const digits = Array.from({ length }, (_, i) => value[i] || '');

  const focusAt = (index: number) => {
    refs.current[index]?.focus?.();
  };

  useEffect(() => {
    if (autoFocus) {
      const t = setTimeout(() => focusAt(0), 80);
      return () => clearTimeout(t);
    }
  }, [autoFocus]);

  const setAt = (index: number, raw: string) => {
    const cleaned = raw.replace(/[^\d]/g, '');
    if (!cleaned) {
      const next = digits.map((d, i) => (i === index ? '' : d)).join('');
      onChange(next);
      return;
    }
    // Paste / autofill of multiple digits
    if (cleaned.length > 1) {
      const next = cleaned.slice(0, length);
      onChange(next);
      const focusIdx = Math.min(next.length, length - 1);
      focusAt(focusIdx);
      if (next.length === length) onComplete?.(next);
      return;
    }
    const nextArr = [...digits];
    nextArr[index] = cleaned;
    const next = nextArr.join('').slice(0, length);
    onChange(next);
    if (index < length - 1) focusAt(index + 1);
    if (next.length === length && !next.includes('')) onComplete?.(next);
  };

  const onKeyPress = (index: number, key: string) => {
    if (key !== 'Backspace') return;
    if (digits[index]) {
      const nextArr = [...digits];
      nextArr[index] = '';
      onChange(nextArr.join(''));
      return;
    }
    if (index > 0) {
      const nextArr = [...digits];
      nextArr[index - 1] = '';
      onChange(nextArr.join(''));
      focusAt(index - 1);
    }
  };

  return (
    <View style={[styles.row, style]}>
      {digits.map((digit, i) => (
        <TextInput
          key={i}
          ref={(el) => {
            refs.current[i] = el;
          }}
          value={digit}
          onChangeText={(t) => setAt(i, t)}
          onKeyPress={({ nativeEvent }) => onKeyPress(i, nativeEvent.key)}
          keyboardType="number-pad"
          textContentType={i === 0 ? 'oneTimeCode' : 'none'}
          autoComplete={i === 0 ? 'sms-otp' : 'off'}
          maxLength={i === 0 ? length : 1}
          selectTextOnFocus
          style={[styles.box, digit ? styles.boxFilled : null]}
          accessibilityLabel={`Digit ${i + 1} of ${length}`}
          {...(Platform.OS === 'android' ? { importantForAutofill: i === 0 ? 'yes' : 'no' } : {})}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignSelf: 'stretch',
    justifyContent: 'space-between',
    gap: 8,
  },
  box: {
    flex: 1,
    minWidth: 0,
    maxWidth: 52,
    aspectRatio: 0.92,
    textAlign: 'center',
    backgroundColor: '#0C0B0A',
    borderWidth: 1,
    borderColor: 'rgba(244, 240, 232, 0.12)',
    borderRadius: Radii.md,
    color: Colors.text,
    fontFamily: Fonts.sansBold,
    fontSize: 22,
    paddingVertical: Platform.OS === 'ios' ? 12 : 8,
  },
  boxFilled: {
    borderColor: 'rgba(214, 180, 119, 0.45)',
  },
});
