/**
 * Circle visual language — premium black + champagne gold (mockup).
 * Functional orbit ring tints (Circle green / Known gray) stay in orbitVisual.
 */
export const Colors = {
  bg: '#0B0B0B',
  bgElevated: '#1A1816',
  bgCard: '#161412',
  bgSecondary: '#12100E',
  bgGlass: 'rgba(22, 20, 18, 0.88)',
  border: 'rgba(244, 240, 232, 0.07)',
  borderStrong: 'rgba(214, 180, 119, 0.18)',
  text: '#F4F0E8',
  textSecondary: '#A39E96',
  textMuted: '#6F6A64',
  /** Champagne gold — primary chrome */
  accent: '#D6B477',
  accentStrong: '#C4A05F',
  accentSoft: 'rgba(214, 180, 119, 0.14)',
  cyan: '#7EB8C9',
  cyanSoft: 'rgba(126, 184, 201, 0.12)',
  success: '#34D399',
  danger: '#C97B7B',
  warning: '#C4A574',
  glow: 'rgba(214, 180, 119, 0.35)',
  /** Orbit node hints */
  node1: '#D6B477',
  node2: '#7EB8C9',
  node3: '#5C5650',
  center: '#F4F0E8',
};

export const Fonts = {
  serif: 'Inter_500Medium',
  serifBold: 'Inter_600SemiBold',
  serifRegular: 'Inter_400Regular',
  wordmark: 'Inter_500Medium',
  wordmarkSemi: 'Inter_500Medium',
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
  sm: 12,
  md: 16,
  lg: 22,
  xl: 28,
  full: 999,
};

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
    fontSize: 28,
    lineHeight: 34,
    letterSpacing: -0.35,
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
