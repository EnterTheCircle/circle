import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { BlurView } from 'expo-blur';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { usePathname, useRouter } from 'expo-router';
import { Colors, Radii } from '@/constants/theme';
import { useApp } from '@/context/AppContext';

const TABS: {
  name: string;
  href: string;
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  iconActive: keyof typeof Ionicons.glyphMap;
}[] = [
  { name: 'index', href: '/', label: 'Circle', icon: 'planet-outline', iconActive: 'planet' },
  {
    name: 'discover',
    href: '/discover',
    label: 'Discover',
    icon: 'compass-outline',
    iconActive: 'compass',
  },
  {
    name: 'introductions',
    href: '/introductions',
    label: 'Intros',
    icon: 'git-network-outline',
    iconActive: 'git-network',
  },
  {
    name: 'profile',
    href: '/profile',
    label: 'Profile',
    icon: 'person-outline',
    iconActive: 'person',
  },
];

/** Custom tab bar — uses Expo Router only (no navigation.emit). */
export function FloatingTabBar(_props?: unknown) {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const pathname = usePathname();
  const { pendingIntroCount, firstMutualLanded, demoMode } = useApp();
  const tourTab = null;
  const tourHighlightPlus = false;

  const left = TABS.slice(0, 2);
  const right = TABS.slice(2);

  const isActive = (tab: (typeof TABS)[number]) => {
    if (tab.name === 'index') {
      return pathname === '/' || pathname === '/index' || pathname.endsWith('/(tabs)');
    }
    return pathname.includes(tab.name);
  };

  const tabKey = (tab: (typeof TABS)[number]) =>
    tab.name === 'index' ? 'circle' : tab.name === 'introductions' ? 'introductions' : tab.name;

  const renderItem = (tab: (typeof TABS)[number]) => {
    const focused = isActive(tab);
    const tourHit = tourTab === tabKey(tab);
    const showBadge = tab.name === 'introductions' && pendingIntroCount > 0;
    const lit = focused || tourHit;
    return (
      <Pressable
        key={tab.name}
        onPress={() => {
          if (tab.name === 'index') router.push('/(tabs)');
          else router.push(tab.href as any);
        }}
        style={[styles.item, tourHit && styles.itemTour]}
      >
        <View style={[styles.iconWrap, lit && styles.iconWrapLit]}>
          <Ionicons
            name={lit ? tab.iconActive : tab.icon}
            size={22}
            color={lit ? Colors.accent : Colors.textMuted}
          />
          {showBadge ? (
            <View style={styles.badge}>
              <Text style={styles.badgeText}>
                {pendingIntroCount > 9 ? '9+' : pendingIntroCount}
              </Text>
            </View>
          ) : null}
        </View>
        <Text style={[styles.label, lit && { color: Colors.accent }]}>{tab.label}</Text>
      </Pressable>
    );
  };

  return (
    <View style={[styles.wrap, { paddingBottom: Math.max(insets.bottom, 12) }]}>
      <Pressable
        style={[styles.plus, tourHighlightPlus && styles.plusTour]}
        onPress={() =>
          router.push(demoMode || firstMutualLanded ? '/connect' : '/connect-contacts')
        }
        accessibilityLabel="Add someone"
      >
        <Ionicons name="person-add" size={22} color={Colors.bg} />
      </Pressable>
      <View style={styles.barHalo} pointerEvents="none">
        <BlurView intensity={28} tint="dark" style={StyleSheet.absoluteFill} />
      </View>
      <View style={styles.bar}>
        <BlurView intensity={64} tint="dark" style={[StyleSheet.absoluteFill, styles.barBlur]} />
        {left.map(renderItem)}
        <View style={styles.spacer} />
        {right.map(renderItem)}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    position: 'absolute',
    left: 12,
    right: 12,
    bottom: 8,
    alignItems: 'center',
    overflow: 'visible',
    zIndex: 40,
  },
  barHalo: {
    position: 'absolute',
    top: 18,
    bottom: -10,
    left: -6,
    right: -6,
    borderRadius: Radii.xl + 8,
    overflow: 'hidden',
    opacity: 0.85,
    zIndex: 15,
  },
  bar: {
    flexDirection: 'row',
    width: '100%',
    borderRadius: Radii.xl,
    borderWidth: 1,
    borderColor: 'rgba(214,180,119,0.28)',
    backgroundColor: 'rgba(11,11,11,0.38)',
    overflow: 'hidden',
    paddingVertical: 10,
    paddingHorizontal: 6,
    zIndex: 20,
    shadowColor: '#000',
    shadowOpacity: 0.55,
    shadowRadius: 28,
    shadowOffset: { width: 0, height: 10 },
    elevation: 18,
  },
  barBlur: {
    backgroundColor: 'rgba(11,11,11,0.28)',
  },
  item: {
    flex: 1,
    alignItems: 'center',
    gap: 3,
  },
  itemTour: {
    borderRadius: 12,
    backgroundColor: Colors.accentSoft,
  },
  iconWrap: {
    width: 36,
    height: 28,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconWrapLit: {
    shadowColor: Colors.accent,
    shadowOpacity: 0.55,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 0 },
  },
  spacer: { width: 64 },
  label: {
    fontSize: 10,
    color: Colors.textMuted,
    fontWeight: '600',
    letterSpacing: 0.3,
  },
  badge: {
    position: 'absolute',
    top: -8,
    right: -10,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: Colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
    borderWidth: 2,
    borderColor: Colors.bg,
  },
  badgeText: { color: Colors.bg, fontSize: 10, fontWeight: '800', lineHeight: 12 },
  plus: {
    width: 56,
    height: 56,
    borderRadius: 28,
    marginBottom: -30,
    zIndex: 30,
    backgroundColor: Colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 3,
    borderColor: Colors.bg,
    shadowColor: '#000',
    shadowOpacity: 0.35,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 },
    elevation: 8,
  },
  plusTour: {
    borderColor: Colors.accent,
    shadowOpacity: 0.9,
    transform: [{ scale: 1.06 }],
  },
});
