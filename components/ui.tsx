import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Image,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  ViewStyle,
  TextStyle,
  StyleProp,
  KeyboardTypeOptions,
  TextInputProps,
} from 'react-native';
import { BlurView } from 'expo-blur';
import { Ionicons } from '@expo/vector-icons';
import { Colors, Fonts, Radii, Spacing, Typography } from '@/constants/theme';
import { avatarSource, hasRealPhoto } from '@/lib/avatars';
import { SkeletonHandoffButton, SquashToggle } from '@/components/motionPrimitives';

export function Screen({ children, style }: { children: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[styles.screen, style]}>{children}</View>;
}

export function Wordmark() {
  return <Text style={styles.wordmark}>MYCIRCLE</Text>;
}

/**
 * App-wide back control: cream chevron in a champagne ring.
 * Never use the system grey filled back button.
 */
export function BackArrow({
  onPress,
  style,
}: {
  onPress: () => void;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <Pressable
      onPress={onPress}
      hitSlop={10}
      accessibilityRole="button"
      accessibilityLabel="Back"
      style={({ pressed }) => [styles.backArrow, pressed && { opacity: 0.75 }, style]}
    >
      <Ionicons name="chevron-back" size={22} color={Colors.text} />
    </Pressable>
  );
}

export function Avatar({
  initials: _initials,
  color = Colors.accent,
  size = 44,
  glow,
  photo,
}: {
  initials: string;
  color?: string;
  size?: number;
  glow?: boolean;
  photo?: string;
}) {
  const [failed, setFailed] = useState(false);
  const real = hasRealPhoto(photo) && !failed;

  return (
    <View
      style={[
        styles.avatar,
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: real ? color + '33' : Colors.bgElevated,
          borderColor: real ? color + '88' : Colors.borderStrong,
          shadowColor: glow ? color : 'transparent',
          shadowOpacity: glow ? 0.55 : 0,
          shadowRadius: glow ? 12 : 0,
          overflow: 'hidden',
        },
      ]}
    >
      <Image
        source={avatarSource(real ? photo : undefined)}
        style={{ width: size, height: size }}
        onError={() => setFailed(true)}
      />
    </View>
  );
}

export function PrimaryButton({
  title,
  onPress,
  variant = 'primary',
  style,
  disabled,
  muted,
  handoff,
  icon,
}: {
  title: string;
  onPress: () => void;
  icon?: React.ComponentProps<typeof Ionicons>['name'];
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
  style?: StyleProp<ViewStyle>;
  disabled?: boolean;
  /** Looks inactive but still receives presses (e.g. gated Message tip). */
  muted?: boolean;
  /** Skeleton-to-content handoff on press — use on lead CTAs. */
  handoff?: boolean;
}) {
  if (handoff) {
    return (
      <SkeletonHandoffButton
        title={title}
        onPress={onPress}
        variant={variant === 'secondary' ? 'outline' : variant}
        disabled={disabled}
        style={style}
      />
    );
  }

  const bg = muted
    ? Colors.bgElevated
    : variant === 'primary'
      ? Colors.accent
      : variant === 'danger'
        ? 'rgba(201,123,123,0.14)'
        : 'transparent';
  const color = muted
    ? Colors.textMuted
    : variant === 'primary'
      ? Colors.bg
      : variant === 'danger'
        ? Colors.danger
        : Colors.accent;
  const border = muted
    ? Colors.borderStrong
    : variant === 'primary'
      ? Colors.accent
      : variant === 'danger'
        ? 'rgba(201,123,123,0.4)'
        : Colors.accent;

  return (
    <Pressable
      disabled={disabled}
      onPress={onPress}
      accessibilityState={{ disabled: !!(disabled || muted) }}
      style={({ pressed }) => [
        styles.button,
        {
          backgroundColor: bg,
          borderColor: border,
          opacity: pressed ? (muted ? 0.85 : 0.7) : disabled ? 0.7 : 1,
        },
        icon ? styles.buttonWithIcon : null,
        style,
      ]}
    >
      {icon ? <Ionicons name={icon} size={19} color={color} /> : null}
      <Text style={[styles.buttonText, { color, letterSpacing: 0 }]} numberOfLines={1}>
        {title}
      </Text>
    </Pressable>
  );
}

export function Chip({
  label,
  active,
  onPress,
}: {
  label: string;
  active?: boolean;
  onPress?: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      style={[
        styles.chip,
        active && { backgroundColor: Colors.accentSoft, borderColor: Colors.accent },
      ]}
    >
      <Text style={[styles.chipText, active && { color: Colors.accent }]}>{label}</Text>
    </Pressable>
  );
}

export function Card({ children, style }: { children: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[styles.card, style]}>{children}</View>;
}

export function SectionTitle({ title, subtitle }: { title: string; subtitle?: string }) {
  return (
    <View style={{ marginBottom: Spacing.md }}>
      <Text style={styles.sectionTitle}>{title}</Text>
      {subtitle ? <Text style={styles.sectionSubtitle}>{subtitle}</Text> : null}
    </View>
  );
}

export function Input({
  value,
  onChangeText,
  placeholder,
  style,
  multiline,
  maxLength,
  autoComplete,
  textContentType,
  keyboardType,
  autoCapitalize,
  autoCorrect,
  secureTextEntry,
  passwordRules,
}: {
  value: string;
  onChangeText: (t: string) => void;
  placeholder?: string;
  style?: StyleProp<TextStyle>;
  multiline?: boolean;
  maxLength?: number;
  autoComplete?: TextInputProps['autoComplete'];
  textContentType?: TextInputProps['textContentType'];
  keyboardType?: KeyboardTypeOptions;
  autoCapitalize?: TextInputProps['autoCapitalize'];
  autoCorrect?: boolean;
  secureTextEntry?: boolean;
  passwordRules?: string;
}) {
  return (
    <TextInput
      value={value}
      onChangeText={(t) => onChangeText(maxLength ? t.slice(0, maxLength) : t)}
      placeholder={placeholder}
      placeholderTextColor={Colors.textMuted}
      style={[styles.input, style]}
      autoCapitalize={autoCapitalize ?? (multiline ? 'sentences' : 'none')}
      autoCorrect={autoCorrect ?? !!multiline}
      multiline={multiline}
      maxLength={maxLength}
      autoComplete={autoComplete}
      textContentType={textContentType}
      keyboardType={keyboardType}
      secureTextEntry={secureTextEntry}
      passwordRules={passwordRules}
    />
  );
}

export function ToggleRow({
  label,
  value,
  onToggle,
  description,
}: {
  label: string;
  value: boolean;
  onToggle: () => void;
  description?: string;
}) {
  return (
    <Pressable onPress={onToggle} style={styles.toggleRow}>
      <View style={{ flex: 1, paddingRight: 12 }}>
        <Text style={styles.toggleLabel}>{label}</Text>
        {description ? <Text style={styles.toggleDesc}>{description}</Text> : null}
      </View>
      <SquashToggle value={value} onToggle={onToggle} />
    </Pressable>
  );
}

export function Badge({ label, tone = 'accent' }: { label: string; tone?: 'accent' | 'cyan' | 'muted' }) {
  const color = tone === 'cyan' ? Colors.cyan : tone === 'muted' ? Colors.textMuted : Colors.accent;
  return (
    <View style={[styles.badge, { borderColor: color + '66', backgroundColor: color + '18' }]}>
      <Text style={[styles.badgeText, { color }]}>{label}</Text>
    </View>
  );
}

export type ToastTone = 'default' | 'warm' | 'error';

export function Toast({
  message,
  tone = 'default',
  leaving = false,
}: {
  message: string;
  tone?: ToastTone;
  leaving?: boolean;
}) {
  const [opacity] = useState(() => new Animated.Value(0));
  const [translateY] = useState(() => new Animated.Value(12));
  const [scale] = useState(() => new Animated.Value(0.96));

  useEffect(() => {
    if (leaving) {
      Animated.parallel([
        Animated.timing(opacity, {
          toValue: 0,
          duration: 320,
          useNativeDriver: true,
        }),
        Animated.timing(translateY, {
          toValue: 8,
          duration: 320,
          useNativeDriver: true,
        }),
        Animated.timing(scale, {
          toValue: 0.97,
          duration: 320,
          useNativeDriver: true,
        }),
      ]).start();
      return;
    }
    opacity.setValue(0);
    translateY.setValue(12);
    scale.setValue(0.96);
    Animated.parallel([
      Animated.timing(opacity, {
        toValue: 1,
        duration: 280,
        useNativeDriver: true,
      }),
      Animated.spring(translateY, {
        toValue: 0,
        friction: 9,
        tension: 80,
        useNativeDriver: true,
      }),
      Animated.spring(scale, {
        toValue: 1,
        friction: 8,
        tension: 90,
        useNativeDriver: true,
      }),
    ]).start();
  }, [message, leaving, opacity, translateY, scale]);

  const toneStyle =
    tone === 'warm'
      ? styles.toastWarm
      : tone === 'error'
        ? styles.toastError
        : null;
  const textStyle =
    tone === 'warm'
      ? styles.toastTextWarm
      : tone === 'error'
        ? styles.toastTextError
        : styles.toastText;

  return (
    <View style={styles.toastWrap} pointerEvents="none">
      <Animated.View
        style={[styles.toastAnim, { opacity, transform: [{ translateY }, { scale }] }]}
      >
        <View style={[styles.toast, toneStyle]}>
          {Platform.OS === 'ios' ? (
            <BlurView
              intensity={tone === 'warm' ? 36 : 28}
              tint="dark"
              style={StyleSheet.absoluteFill}
            />
          ) : null}
          <Text style={textStyle}>{message}</Text>
        </View>
      </Animated.View>
    </View>
  );
}

export function LoadingBlock() {
  return (
    <View style={{ padding: 40, alignItems: 'center' }}>
      <ActivityIndicator color={Colors.accent} />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: Colors.bg,
  },
  wordmark: {
    ...Typography.wordmark,
    color: Colors.text,
  },
  backArrow: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: Colors.accent,
    backgroundColor: 'transparent',
  },
  avatar: {
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
  },
  avatarText: {
    fontFamily: Fonts.sansBold,
    letterSpacing: 0.5,
  },
  button: {
    paddingVertical: 13,
    paddingHorizontal: 18,
    borderRadius: Radii.full,
    alignItems: 'center',
    borderWidth: 1.5,
    minHeight: 46,
    justifyContent: 'center',
  },
  buttonWithIcon: { flexDirection: 'row', gap: 8 },
  buttonText: {
    ...Typography.button,
  },
  chip: {
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: Radii.full,
    borderWidth: 1,
    borderColor: Colors.borderStrong,
    backgroundColor: Colors.bgElevated,
    marginRight: 8,
  },
  chipText: {
    color: Colors.textSecondary,
    fontFamily: Fonts.sansMedium,
    fontSize: 13,
  },
  card: {
    backgroundColor: Colors.bgCard,
    borderRadius: Radii.lg,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: Spacing.lg,
  },
  sectionTitle: {
    ...Typography.titleSm,
  },
  sectionSubtitle: {
    ...Typography.subtitle,
    marginTop: 6,
  },
  input: {
    backgroundColor: Colors.bgElevated,
    borderWidth: 1,
    borderColor: Colors.borderStrong,
    borderRadius: Radii.lg,
    paddingHorizontal: 16,
    paddingVertical: 14,
    color: Colors.text,
    fontFamily: Fonts.sans,
    fontSize: 16,
    lineHeight: 22,
    letterSpacing: 0,
  },
  toggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Colors.border,
  },
  toggleLabel: {
    color: Colors.text,
    fontFamily: Fonts.sansMedium,
    fontSize: 15,
  },
  toggleDesc: {
    color: Colors.textMuted,
    fontFamily: Fonts.sans,
    fontSize: 12,
    lineHeight: 16,
    marginTop: 3,
  },
  badge: {
    alignSelf: 'flex-start',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: Radii.full,
    borderWidth: 1,
  },
  badgeText: {
    fontFamily: Fonts.sansBold,
    fontSize: 10,
    letterSpacing: 0.5,
  },
  toastWrap: {
    position: 'absolute',
    // Clear the floating tab bar (~96) + home indicator — never sit on the tabs.
    bottom: 118,
    left: 24,
    right: 24,
    alignItems: 'center',
    zIndex: 100,
  },
  toastAnim: {
    maxWidth: 340,
    width: '100%',
  },
  toast: {
    overflow: 'hidden',
    backgroundColor: Platform.OS === 'ios' ? 'rgba(22,20,18,0.72)' : Colors.bgCard,
    borderRadius: Radii.lg,
    borderWidth: 1,
    borderColor: 'rgba(244,240,232,0.1)',
    paddingVertical: 13,
    paddingHorizontal: 18,
    shadowColor: '#000',
    shadowOpacity: 0.35,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 8 },
    elevation: 8,
  },
  toastWarm: {
    backgroundColor: Platform.OS === 'ios' ? 'rgba(48,38,28,0.78)' : 'rgba(42,34,26,0.96)',
    borderColor: 'rgba(214,180,119,0.42)',
    shadowColor: '#D6B477',
    shadowOpacity: 0.18,
  },
  toastError: {
    backgroundColor: Platform.OS === 'ios' ? 'rgba(40,28,28,0.78)' : 'rgba(36,26,26,0.96)',
    borderColor: 'rgba(201,123,123,0.45)',
  },
  toastText: {
    color: Colors.textSecondary,
    textAlign: 'center',
    fontFamily: Fonts.sansMedium,
    fontSize: 14,
    lineHeight: 20,
    letterSpacing: 0.1,
  },
  toastTextWarm: {
    color: Colors.text,
    textAlign: 'center',
    fontFamily: Fonts.sansMedium,
    fontSize: 14,
    lineHeight: 21,
    letterSpacing: 0.15,
  },
  toastTextError: {
    color: '#E8C4C4',
    textAlign: 'center',
    fontFamily: Fonts.sansMedium,
    fontSize: 14,
    lineHeight: 20,
    letterSpacing: 0.1,
  },
});
