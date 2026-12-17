import React from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Colors, Fonts, Radii } from '@/constants/theme';
import { SkeletonHandoffButton } from '@/components/motionPrimitives';

export function ListCta({
  title,
  onPress,
  variant = 'primary',
  disabled,
  muted,
  compact,
  handoff,
}: {
  title: string;
  onPress: () => void;
  variant?: 'primary' | 'outline' | 'ghost';
  disabled?: boolean;
  /** Looks inactive but still receives presses (gated Message tip). */
  muted?: boolean;
  compact?: boolean;
  /** Skeleton handoff on lead actions (Connect, Ask, etc.). */
  handoff?: boolean;
}) {
  if (handoff && variant === 'primary' && !disabled && !muted) {
    return (
      <SkeletonHandoffButton
        title={title}
        onPress={onPress}
        variant="primary"
        compact={compact}
        style={compact ? undefined : { alignSelf: 'flex-end' }}
      />
    );
  }
  return (
    <Pressable
      onPress={(e) => {
        e.stopPropagation?.();
        if (disabled) return;
        onPress();
      }}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityState={{ disabled: !!(disabled || muted) }}
      style={({ pressed }) => [
        styles.cta,
        compact && styles.ctaCompact,
        variant === 'primary' && styles.ctaPrimary,
        variant === 'outline' && styles.ctaOutline,
        variant === 'ghost' && styles.ctaGhost,
        (disabled || muted) && styles.ctaDisabled,
        pressed && !disabled && { opacity: muted ? 0.9 : 0.82 },
      ]}
    >
      <Text
        style={[
          styles.ctaTxt,
          compact && styles.ctaTxtCompact,
          variant === 'primary' && styles.ctaTxtPrimary,
          variant === 'outline' && styles.ctaTxtOutline,
          variant === 'ghost' && styles.ctaTxtGhost,
          (disabled || muted) && styles.ctaTxtDisabled,
        ]}
        numberOfLines={1}
      >
        {title}
      </Text>
    </Pressable>
  );
}

export function ListSectionLabel({
  title,
  count,
  open,
  onToggle,
}: {
  title: string;
  count?: number;
  open?: boolean;
  onToggle?: () => void;
}) {
  if (!onToggle) {
    return <Text style={[styles.section, styles.sectionStatic]}>{title}</Text>;
  }
  const expanded = open !== false;
  return (
    <Pressable
      onPress={onToggle}
      style={styles.sectionToggle}
      accessibilityRole="button"
      accessibilityState={{ expanded }}
      accessibilityLabel={`${title}${typeof count === 'number' ? `, ${count}` : ''}`}
    >
      <View style={styles.sectionToggleLeft}>
        <Text style={styles.section}>{title}</Text>
        {typeof count === 'number' ? (
          <Text style={styles.sectionCount}>{count}</Text>
        ) : null}
      </View>
      <Ionicons
        name={expanded ? 'chevron-up' : 'chevron-down'}
        size={16}
        color={Colors.textMuted}
      />
    </Pressable>
  );
}

export function PersonListCard({
  avatar,
  title,
  subtitle,
  titleGhost,
  badge,
  right,
  footer,
  onPress,
  dim,
  style,
}: {
  avatar: React.ReactNode;
  title: string;
  subtitle?: string | null;
  titleGhost?: boolean;
  badge?: React.ReactNode;
  right?: React.ReactNode;
  footer?: React.ReactNode;
  onPress?: () => void;
  dim?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const body = (
    <>
      <View style={styles.row}>
        {avatar}
        <View style={styles.mid}>
          <View style={styles.titleRow}>
            <Text style={[styles.title, titleGhost && styles.titleGhost]} numberOfLines={1}>
              {title}
            </Text>
            {badge}
          </View>
          {subtitle ? (
            <Text style={styles.subtitle} numberOfLines={2}>
              {subtitle}
            </Text>
          ) : null}
        </View>
        {right ? <View style={styles.right}>{right}</View> : null}
      </View>
      {footer ? <View style={styles.footer}>{footer}</View> : null}
    </>
  );

  if (onPress) {
    return (
      <Pressable
        onPress={onPress}
        style={({ pressed }) => [styles.card, dim && styles.dim, pressed && { opacity: 0.92 }, style]}
      >
        {body}
      </Pressable>
    );
  }

  return <View style={[styles.card, dim && styles.dim, style]}>{body}</View>;
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: Colors.bgCard,
    borderRadius: Radii.lg,
    borderWidth: 1,
    borderColor: Colors.border,
    paddingVertical: 14,
    paddingHorizontal: 14,
    marginBottom: 10,
  },
  dim: { opacity: 0.72 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  mid: { flex: 1, minWidth: 0 },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minWidth: 0,
  },
  title: {
    color: Colors.text,
    fontFamily: Fonts.sansSemi,
    fontSize: 16,
    lineHeight: 22,
    letterSpacing: -0.2,
    flexShrink: 1,
  },
  titleGhost: {
    color: Colors.textSecondary,
    fontStyle: 'italic',
  },
  subtitle: {
    color: Colors.textMuted,
    fontFamily: Fonts.sans,
    fontSize: 13,
    lineHeight: 18,
    marginTop: 2,
  },
  right: {
    alignItems: 'flex-end',
    justifyContent: 'center',
    gap: 6,
    flexShrink: 0,
    maxWidth: 188,
  },
  section: {
    color: Colors.textMuted,
    fontFamily: Fonts.sansSemi,
    fontSize: 11,
    letterSpacing: 1.1,
    textTransform: 'uppercase',
  },
  sectionStatic: {
    marginTop: 8,
    marginBottom: 10,
  },
  sectionToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 10,
    marginTop: 4,
    marginBottom: 2,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: 'rgba(214,180,119,0.14)',
  },
  sectionToggleLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  sectionCount: {
    color: Colors.accent,
    fontFamily: Fonts.sansSemi,
    fontSize: 12,
    minWidth: 22,
    textAlign: 'center',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: Radii.full,
    backgroundColor: 'rgba(214, 180, 119, 0.16)',
    overflow: 'hidden',
    letterSpacing: 0.2,
  },
  footer: {
    marginTop: 4,
    gap: 8,
  },
  cta: {
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderRadius: Radii.full,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 38,
    borderWidth: 1.5,
    alignSelf: 'flex-end',
  },
  ctaCompact: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    minHeight: 34,
  },
  ctaPrimary: {
    backgroundColor: Colors.accent,
    borderColor: Colors.accent,
  },
  ctaOutline: {
    backgroundColor: 'transparent',
    borderColor: Colors.accent,
  },
  ctaGhost: {
    backgroundColor: 'transparent',
    borderColor: 'transparent',
  },
  ctaDisabled: {
    backgroundColor: Colors.bgElevated,
    borderColor: Colors.borderStrong,
  },
  ctaTxt: {
    fontFamily: Fonts.sansSemi,
    fontSize: 14,
    letterSpacing: 0.1,
  },
  ctaTxtCompact: { fontSize: 13 },
  ctaTxtPrimary: { color: Colors.bg },
  ctaTxtOutline: { color: Colors.accent },
  ctaTxtGhost: { color: Colors.textMuted },
  ctaTxtDisabled: { color: Colors.textMuted },
});
