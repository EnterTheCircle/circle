import React, { useMemo } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { Glyph } from '@/components/Glyph';
import { getPerson } from '@/constants/mockData';
import { ADD_COPY } from '@/constants/addCopy';
import { Colors, Fonts, Radii, Spacing, Typography } from '@/constants/theme';

const CIRCLE_METHODS: {
  href: '/connect-phrase' | '/connect-qr';
  title: string;
  body: string;
  icon: keyof typeof Ionicons.glyphMap;
}[] = [
  {
    href: '/connect-phrase',
    title: 'Phrase',
    body: 'You activate. They confirm within 2 hours.',
    icon: 'text-outline',
  },
  {
    href: '/connect-qr',
    title: 'QR code',
    body: 'They scan once — then it changes.',
    icon: 'qr-code-outline',
  },
];

export default function ConnectScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const web = Platform.OS === 'web';
  const params = useLocalSearchParams<{ personId?: string; intent?: string }>();
  const personId = Array.isArray(params.personId) ? params.personId[0] : params.personId;
  const intent = Array.isArray(params.intent) ? params.intent[0] : params.intent;
  const person = useMemo(() => (personId ? getPerson(personId) : undefined), [personId]);
  const forKnownUpgrade = !!person && (intent === 'circle' || person.layer === 'known');
  const firstName = person?.firstName || person?.name?.split(/\s+/)[0] || 'them';

  const pushCircle = (href: (typeof CIRCLE_METHODS)[number]['href']) => {
    if (personId) {
      router.push({ pathname: href, params: { personId, intent: 'circle' } });
    } else {
      router.push(href);
    }
  };

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={{
        paddingTop: insets.top + 20,
        paddingBottom: insets.bottom + 40,
        paddingHorizontal: web ? 32 : Spacing.lg,
      }}
      showsVerticalScrollIndicator={false}
    >
      <Pressable style={styles.close} onPress={() => router.back()} hitSlop={12}>
        <Glyph name="close" size={18} color={Colors.textSecondary} />
      </Pressable>

      <Text style={styles.kicker}>{forKnownUpgrade ? 'Circle' : 'Add'}</Text>
      <Text style={styles.title}>
        {forKnownUpgrade ? `Add ${firstName} to Circle` : 'Add someone'}
      </Text>
      <Text style={styles.subtitle}>
        {forKnownUpgrade
          ? 'Confirm together with a phrase or QR — then they’re in Circle.'
          : 'Known is yours alone. Circle needs both of you.'}
      </Text>

      {!forKnownUpgrade ? (
        <View style={styles.panel}>
          <View style={styles.panelHead}>
            <View style={[styles.layerDot, styles.layerDotKnown]} />
            <Text style={styles.panelLabel}>Known</Text>
          </View>
          <MethodRow
            title="From contacts"
            body="Save people from your phone — soft, not mutual."
            icon="people-outline"
            tone="known"
            onPress={() =>
              router.push({
                pathname: '/connect-contacts',
                params: personId ? { intent: 'know', personId } : { intent: 'know' },
              })
            }
          />
        </View>
      ) : null}

      <View style={[styles.panel, styles.panelCircle]}>
        <View style={styles.panelHead}>
          <View style={[styles.layerDot, styles.layerDotCircle]} />
          <Text style={styles.panelLabel}>{ADD_COPY.addToCircle}</Text>
        </View>
        {CIRCLE_METHODS.map((m) => (
          <MethodRow
            key={m.href}
            title={m.title}
            body={m.body}
            icon={m.icon}
            tone="circle"
            onPress={() => pushCircle(m.href)}
          />
        ))}
      </View>
    </ScrollView>
  );
}

function MethodRow({
  title,
  body,
  icon,
  tone,
  onPress,
}: {
  title: string;
  body: string;
  icon: keyof typeof Ionicons.glyphMap;
  tone: 'known' | 'circle';
  onPress: () => void;
}) {
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [styles.row, pressed && { opacity: 0.88 }]}>
      <View style={[styles.iconWrap, tone === 'circle' && styles.iconWrapCircle]}>
        <Ionicons name={icon} size={20} color={tone === 'circle' ? '#34D399' : Colors.accent} />
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={styles.rowTitle}>{title}</Text>
        <Text style={styles.rowBody}>{body}</Text>
      </View>
      <Ionicons name="chevron-forward" size={16} color={Colors.textMuted} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.bg },
  close: { alignSelf: 'flex-end', padding: 8, marginBottom: 4 },
  kicker: {
    color: Colors.accent,
    fontFamily: Fonts.sansSemi,
    fontSize: 12,
    letterSpacing: 1.2,
    textTransform: 'uppercase',
    marginBottom: 6,
  },
  title: {
    ...Typography.hero,
    fontSize: 30,
    letterSpacing: -0.6,
  },
  subtitle: {
    color: Colors.textSecondary,
    fontFamily: Fonts.sans,
    fontSize: 15,
    lineHeight: 22,
    marginTop: 8,
    marginBottom: 22,
  },
  panel: {
    backgroundColor: Colors.bgCard,
    borderRadius: Radii.xl,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Colors.borderStrong,
    paddingVertical: 6,
    paddingHorizontal: 6,
    marginBottom: 14,
  },
  panelCircle: {
    borderColor: 'rgba(52,211,153,0.22)',
  },
  panelHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingTop: 10,
    paddingBottom: 6,
  },
  layerDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  layerDotKnown: {
    backgroundColor: '#9CA3AF',
  },
  layerDotCircle: {
    backgroundColor: '#34D399',
  },
  panelLabel: {
    color: Colors.textMuted,
    fontFamily: Fonts.sansSemi,
    fontSize: 11,
    letterSpacing: 0.8,
    textTransform: 'uppercase',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 12,
    paddingHorizontal: 10,
    borderRadius: Radii.lg,
  },
  iconWrap: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: Colors.accentSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconWrapCircle: {
    backgroundColor: 'rgba(52,211,153,0.12)',
  },
  rowTitle: {
    color: Colors.text,
    fontFamily: Fonts.sansSemi,
    fontSize: 16,
    letterSpacing: -0.2,
  },
  rowBody: {
    color: Colors.textSecondary,
    fontFamily: Fonts.sans,
    fontSize: 13,
    lineHeight: 18,
    marginTop: 2,
  },
});
