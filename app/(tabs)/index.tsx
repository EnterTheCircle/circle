import React, { useEffect, useMemo, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { ForceNetworkGraph } from '@/components/ForceNetworkGraph';
import { ProfilePreview } from '@/components/ProfilePreview';
import { Logo } from '@/components/Logo';
import { Avatar } from '@/components/ui';
import {
  Person,
  activeCircle,
  getPerson,
  initialsFromName,
  reachThroughCircle,
} from '@/constants/mockData';
import { Colors, Fonts, Spacing } from '@/constants/theme';
import { useApp } from '@/context/AppContext';
import CircleWeb from '@/components/web/CirclePage';
import { EmptyStateCoach } from '@/components/EmptyStateCoach';
import { useIsNarrowWeb } from '@/lib/useWebLayout';

/** Room above the floating tab bar for orbit edge. */
const TAB_CLEARANCE = 96;
const HEADER_BLOCK = 52;

export default function CircleScreen() {
  const narrowWeb = useIsNarrowWeb();
  // Phone browsers get the mobile layout — desktop web keeps CircleWeb.
  if (Platform.OS === 'web' && !narrowWeb) return <CircleWeb />;
  return <CircleNative />;
}

function CircleNative() {
  const insets = useSafeAreaInsets();
  const { width: winW, height: winH } = useWindowDimensions();
  const router = useRouter();
  const params = useLocalSearchParams<{ focus?: string }>();
  const {
    unreadCount,
    pendingIntroCount,
    isSaved,
    rememberPerson,
    requestIntro,
    askHerToIntroduce,
    profile,
    demoMode,
    startTour,
  } = useApp();
  const [focusId, setFocusId] = useState('me');
  const [preview, setPreview] = useState<Person | null>(null);

  // Discover "Ask …" lands here with ?focus=<personId> to center their orbit.
  useEffect(() => {
    const raw = params.focus;
    const id = Array.isArray(raw) ? raw[0] : raw;
    if (!id || id === 'me') return;
    if (!getPerson(id)) return;
    setFocusId(id);
    setPreview(null);
  }, [params.focus]);

  const bottomClear = Math.max(insets.bottom, 8) + TAB_CLEARANCE;
  const forceGraphW = Math.floor(winW);
  const forceGraphH = Math.max(
    360,
    Math.floor(winH - insets.top - HEADER_BLOCK - bottomClear + 8)
  );

  const reachCount = useMemo(
    () => activeCircle().length + reachThroughCircle().length,
    [demoMode]
  );

  const statusLine = useMemo(() => {
    if (preview) {
      const role = preview.showProfession === false ? null : preview.profession;
      return role ? `${role} · ${preview.firstName}` : `Path · ${preview.firstName}`;
    }
    if (focusId !== 'me') {
      const name = getPerson(focusId)?.firstName;
      return name ? `${name}'s circle` : null;
    }
    if (pendingIntroCount > 0) {
      return pendingIntroCount === 1
        ? '1 intro waiting'
        : `${pendingIntroCount} intros waiting`;
    }
    if (unreadCount > 0) {
      return unreadCount === 1 ? '1 new update' : `${unreadCount} new updates`;
    }
    if (reachCount > 0) {
      return reachCount === 1 ? '1 person in reach' : `${reachCount} people in reach`;
    }
    return null;
  }, [preview, focusId, pendingIntroCount, unreadCount, reachCount]);

  const mePerson = useMemo<Person>(() => {
    const name = profile.name?.trim() || 'You';
    return {
      id: 'me',
      name,
      firstName: name.split(/\s+/)[0] || 'You',
      profession:
        [profile.profession, profile.company].filter((s) => s?.trim()).join(' · ') || 'Member',
      location: profile.location || '',
      interests: profile.interests || [],
      bio: profile.bio || '',
      degree: 0,
      color: '#FFFFFF',
      initials: initialsFromName(name),
      photo: profile.photo,
    };
  }, [profile]);

  return (
    <View style={[styles.screen, { paddingTop: insets.top + 2 }]}>
      {/* Ember field — warm lamplight, not cool neon. */}
      <LinearGradient
        colors={['#1A1612', Colors.bg, '#12100E']}
        locations={[0, 0.45, 1]}
        style={StyleSheet.absoluteFill}
        pointerEvents="none"
      />
      <LinearGradient
        colors={['rgba(196,165,116,0.1)', 'transparent', 'rgba(126,184,201,0.04)']}
        style={StyleSheet.absoluteFill}
        pointerEvents="none"
      />
      <View style={styles.header}>
        <View style={styles.headerBrand}>
          <Logo stacked size={38} />
          {statusLine ? <Text style={styles.status}>{statusLine}</Text> : null}
        </View>
        <View style={styles.topActions}>
          <Pressable style={styles.iconBtn} onPress={startTour} hitSlop={8}>
            <Text style={styles.tourMark}>?</Text>
          </Pressable>
          <Pressable style={styles.bell} onPress={() => router.push('/notifications')}>
            <Ionicons name="notifications-outline" size={20} color={Colors.text} />
            {unreadCount > 0 ? (
              <View style={styles.dot}>
                <Text style={styles.dotText}>{unreadCount}</Text>
              </View>
            ) : null}
          </Pressable>
          <Pressable onPress={() => router.push('/(tabs)/profile')}>
            <Avatar
              initials={initialsFromName(profile.name)}
              color={Colors.accent}
              size={34}
              photo={profile.photo}
            />
          </Pressable>
        </View>
      </View>

      {focusId === 'me' && !preview ? <EmptyStateCoach /> : null}

      <View
        style={[
          styles.globeArea,
          { paddingBottom: preview ? 0 : bottomClear - 28 },
        ]}
      >
        <ForceNetworkGraph
          width={forceGraphW}
          height={forceGraphH}
          focusId={focusId}
          highlightId={preview?.id}
          mePerson={mePerson}
          onInvite={() => router.push('/connect')}
          onFocusPerson={(p) => {
            setPreview(null);
            setFocusId(p.id === 'me' || p.degree === 0 ? 'me' : p.id);
          }}
          onOpenProfile={(p) => setPreview(p)}
        />
      </View>

      {preview ? (
        <View
          style={[styles.previewDock, { bottom: Math.max(insets.bottom, 8) + 88 }]}
          pointerEvents="box-none"
        >
          <ProfilePreview
            person={preview}
            saved={isSaved(preview.id)}
            bottomInset={0}
            onClose={() => setPreview(null)}
            onView={() => {
              if (preview.id === 'me') router.push('/(tabs)/profile');
              else router.push(`/person/${preview.id}`);
              setPreview(null);
            }}
            onSave={() => {
              if (preview.id !== 'me') rememberPerson(preview.id);
            }}
            onIntro={() => {
              // Known soft-add: stay on orbit / add flow — don't fake an intro.
              if (preview.layer === 'known') {
                setFocusId(preview.id);
                setPreview(null);
                return;
              }
              // Direct: drill into their neighborhood to pick who to ask them to introduce.
              if (preview.degree === 1) {
                setFocusId(preview.id);
                setPreview(null);
                return;
              }
              // FoF / drilled neighbor: ask the bridge (focus or via) for an intro.
              const bridgeId = preview.viaId || (focusId !== 'me' ? focusId : undefined);
              const bridge = bridgeId ? getPerson(bridgeId) : undefined;
              if (bridge && focusId !== 'me' && bridgeId === focusId) {
                void askHerToIntroduce(bridge, preview);
              } else {
                requestIntro(
                  preview.id,
                  '',
                  bridgeId ? { id: bridgeId, name: preview.via || bridge?.name } : undefined
                );
              }
              setPreview(null);
              router.push('/(tabs)/introductions');
            }}
            onAddToCircle={() => {
              router.push({
                pathname: '/connect',
                params: { personId: preview.id, intent: 'circle' },
              });
              setPreview(null);
            }}
          />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.bg, paddingHorizontal: Spacing.sm },
  previewDock: {
    position: 'absolute',
    left: Spacing.sm,
    right: Spacing.sm,
    zIndex: 35,
  },
  header: {
    minHeight: 72,
    justifyContent: 'center',
    paddingHorizontal: 4,
    marginBottom: 4,
  },
  headerBrand: {
    alignItems: 'center',
    paddingHorizontal: 56,
  },
  topActions: {
    position: 'absolute',
    right: 4,
    top: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  iconBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    borderWidth: 1,
    borderColor: Colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Colors.bgCard,
  },
  tourMark: { color: Colors.accent, fontSize: 15, fontWeight: '800' },
  bell: {
    width: 34,
    height: 34,
    borderRadius: 17,
    borderWidth: 1,
    borderColor: Colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Colors.bgCard,
  },
  dot: {
    position: 'absolute',
    top: -2,
    right: -2,
    minWidth: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: Colors.accentStrong,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 3,
  },
  dotText: { color: Colors.bg, fontSize: 9, fontWeight: '700' },
  status: {
    color: Colors.textMuted,
    fontFamily: Fonts.sansMedium,
    fontSize: 12,
    letterSpacing: 0.2,
    marginTop: 8,
    textAlign: 'center',
  },
  globeArea: {
    flex: 1,
    justifyContent: 'flex-start',
    alignItems: 'stretch',
    overflow: 'visible',
    marginTop: 0,
  },
});
