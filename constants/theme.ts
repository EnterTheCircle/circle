/**
 * Circle visual language — dark theme with warm neutrals.
 * Type: soft Inter for titles + UI; light wordmark (no heavy display serif).
 */
export const Colors = {
  bg: '#141210',
  bgElevated: '#1C1916',
  bgCard: '#24201C',
  bgGlass: 'rgba(36, 32, 28, 0.78)',
  border: 'rgba(245, 236, 220, 0.1)',
  borderStrong: 'rgba(245, 236, 220, 0.16)',
  text: '#F5ECDC',
  textSecondary: '#C9BBA8',
  textMuted: '#8F8578',
  /** Muted gold — UI chrome; does not replace orbit ring tints */
  accent: '#C4A574',
  accentStrong: '#B8956A',
  accentSoft: 'rgba(196, 165, 116, 0.18)',
  cyan: '#7EB8C9',
  cyanSoft: 'rgba(126, 184, 201, 0.15)',
  success: '#8FBC8F',
  danger: '#D98989',
  warning: '#D4B483',
  glow: 'rgba(196, 165, 116, 0.28)',
  /** Orbit node hints (kept distinct from UI gold) */
  node1: '#D4A574',
  node2: '#7EB8C9',
  node3: '#5C5650',
  center: '#F5ECDC',
};

export const Fonts = {
  /** Soft titles — Inter medium/semibold (Playfair retired for softer feel) */
  serif: 'Inter_500Medium',
  serifBold: 'Inter_600SemiBold',
  serifRegular: 'Inter_400Regular',
  /** Brand wordmark under logo — light Inter, not Cormorant */
  wordmark: 'Inter_500Medium',
  wordmarkSemi: 'Inter_500Medium',
  /** Inter — body / UI */
  sans: 'Inter_400Regular',
  sansMedium: 'Inter_500Medium',
  sansSemi: 'Inter_600SemiBold',
  sansBold: 'Inter_700Bold',
};

export const Spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
  xxxl: 48,
};

export const Radii = {
  sm: 10,
  md: 14,
  lg: 20,
  xl: 28,
  full: 999,
};

/**
 * Mobile-first type ramp.
 * Prefer these over ad-hoc fontSize/fontWeight so hierarchy stays consistent.
 */
export const Typography = {
  wordmark: {
    fontFamily: Fonts.wordmark,
    fontSize: 15,
    letterSpacing: 0.4,
    fontWeight: '500' as const,
    color: Colors.textSecondary,
  },
  hero: {
    fontFamily: Fonts.serifBold,
    fontSize: 30,
    lineHeight: 36,
    letterSpacing: -0.4,
    color: Colors.text,
  },
  title: {
    fontFamily: Fonts.serifBold,
    fontSize: 24,
    lineHeight: 30,
    letterSpacing: -0.3,
    color: Colors.text,
  },
  titleSm: {
    fontFamily: Fonts.serif,
    fontSize: 20,
    lineHeight: 26,
    letterSpacing: -0.2,
    color: Colors.text,
  },
  subtitle: {
    fontFamily: Fonts.sans,
    fontSize: 15,
    lineHeight: 22,
    letterSpacing: 0.1,
    color: Colors.textSecondary,
  },
  body: {
    fontFamily: Fonts.sans,
    fontSize: 16,
    lineHeight: 24,
    letterSpacing: 0.15,
    color: Colors.text,
  },
  bodySm: {
    fontFamily: Fonts.sans,
    fontSize: 14,
    lineHeight: 20,
    letterSpacing: 0.1,
    color: Colors.textSecondary,
  },
  label: {
    fontFamily: Fonts.sansSemi,
    fontSize: 11,
    lineHeight: 14,
    letterSpacing: 1.1,
    textTransform: 'uppercase' as const,
    color: Colors.textMuted,
  },
  caption: {
    fontFamily: Fonts.sansMedium,
    fontSize: 12,
    lineHeight: 16,
    letterSpacing: 0.2,
    color: Colors.textMuted,
  },
  button: {
    fontFamily: Fonts.sansSemi,
    fontSize: 15,
    lineHeight: 20,
    letterSpacing: 0.2,
  },
  meta: {
    fontFamily: Fonts.sans,
    fontSize: 13,
    lineHeight: 18,
    letterSpacing: 0.1,
    color: Colors.textMuted,
  },
};
