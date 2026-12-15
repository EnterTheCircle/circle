import React, { useMemo } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { Glyph } from '@/components/Glyph';
import { getPerson } from '@/constants/mockData';
import { Colors, Fonts, Radii, Spacing, Typography } from '@/constants/theme';
import { ORBIT_LAYER_RING } from '@/lib/orbitVisual';

const CIRCLE_METHODS: {
  href: '/connect-phrase' | '/connect-qr';
  title: string;
  hint: string;
  icon: keyof typeof Ionicons.glyphMap;
}[] = [
  {
    href: '/connect-phrase',
    title: 'Phrase',
    hint: 'Live words',
    icon: 'text-outline',
  },
  {
    href: '/connect-qr',
    title: 'QR or link',
    hint: 'One use',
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
        paddingTop: insets.top + 24,
        paddingBottom: insets.bottom + 48,
        paddingHorizontal: web ? 32 : Spacing.lg,
      }}
      showsVerticalScrollIndicator={false}
    >
      <Pressable style={styles.close} onPress={() => router.back()} hitSlop={12}>
        <Glyph name="close" size={18} color={Colors.textMuted} />
      </Pressable>

      <Text style={styles.kicker}>{forKnownUpgrade ? 'Circle' : 'Add'}</Text>
      <Text style={styles.title}>
        {forKnownUpgrade ? `Add ${firstName}` : 'Add someone'}
      </Text>
      <Text style={styles.subtitle}>
        {forKnownUpgrade ? 'Phrase or QR — either finishes if you’re both Known.' : 'Known first. Circle when you’re ready.'}
      </Text>

      {!forKnownUpgrade ? (
        <View style={styles.block}>
          <Text style={styles.section}>Known</Text>
          <MethodRow
            title="Contacts"
            hint="Soft add"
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

      <View style={styles.block}>
        <Text style={styles.section}>Circle</Text>
        {CIRCLE_METHODS.map((m) => (
          <MethodRow
            key={m.href}
            title={m.title}
            hint={m.hint}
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
  hint,
  icon,
  tone,
  onPress,
}: {
  title: string;
  hint: string;
  icon: keyof typeof Ionicons.glyphMap;
  tone: 'known' | 'circle';
  onPress: () => void;
}) {
  const accent = tone === 'circle' ? ORBIT_LAYER_RING.circle : Colors.accent;
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [styles.row, pressed && { opacity: 0.86 }]}
    >
      <View
        style={[
          styles.iconWrap,
          tone === 'circle' ? styles.iconCircle : styles.iconKnown,
        ]}
      >
        <Ionicons name={icon} size={18} color={accent} />
      </View>
      <Text style={styles.rowTitle}>{title}</Text>
      <Text style={styles.rowHint}>{hint}</Text>
      <Ionicons name="chevron-forward" size={16} color={Colors.textMuted} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.bg },
  close: { alignSelf: 'flex-end', padding: 8, marginBottom: 8 },
  kicker: {
    color: Colors.accent,
    fontFamily: Fonts.sansSemi,
    fontSize: 11,
    letterSpacing: 1.6,
    textTransform: 'uppercase',
    marginBottom: 10,
  },
  title: {
    ...Typography.hero,
    fontSize: 32,
    letterSpacing: -0.7,
  },
  subtitle: {
    color: Colors.textMuted,
    fontFamily: Fonts.sans,
    fontSize: 14,
    lineHeight: 20,
    marginTop: 8,
    marginBottom: 36,
  },
  block: {
    marginBottom: 28,
  },
  section: {
    color: Colors.textMuted,
    fontFamily: Fonts.sansSemi,
    fontSize: 11,
    letterSpacing: 1.2,
    textTransform: 'uppercase',
    marginBottom: 10,
    marginLeft: 2,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingVertical: 16,
    paddingHorizontal: 14,
    marginBottom: 8,
    borderRadius: Radii.lg,
    backgroundColor: Colors.bgCard,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(244,240,232,0.08)',
  },
  iconWrap: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconKnown: {
    backgroundColor: 'rgba(214,180,119,0.12)',
  },
  iconCircle: {
    backgroundColor: 'rgba(52,211,153,0.1)',
  },
  rowTitle: {
    flex: 1,
    color: Colors.text,
    fontFamily: Fonts.sansSemi,
    fontSize: 16,
    letterSpacing: -0.2,
  },
  rowHint: {
    color: Colors.textMuted,
    fontFamily: Fonts.sans,
    fontSize: 12,
  },
});
