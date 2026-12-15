import React, { useState } from 'react';
import { Alert, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { Avatar } from '@/components/ui';
import { NETWORK_STATS, initialsFromName } from '@/constants/mockData';
import { Colors, Fonts, Radii, Spacing, Typography } from '@/constants/theme';
import { useApp } from '@/context/AppContext';
import { pickProfilePhoto } from '@/lib/pickProfilePhoto';
import { FoundersBadge } from '@/components/FoundersBadge';
import { isFounderUser } from '@/lib/founder';
import { profileWorkLine } from '@/lib/profileDisplay';
import ProfileWeb from '@/components/web/ProfilePage';
import { PremiumBackdrop } from '@/components/PremiumBackdrop';
import { useIsNarrowWeb } from '@/lib/useWebLayout';

export default function ProfileScreen() {
  const narrowWeb = useIsNarrowWeb();
  if (Platform.OS === 'web' && !narrowWeb) return <ProfileWeb />;
  return <ProfileNative />;
}

function ProfileNative() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const {
    profile,
    saved,
    account,
    demoMode,
    signOut,
    deleteAccount,
    startTour,
    updateProfile,
    showToast,
  } = useApp();
  const [deleting, setDeleting] = useState(false);

  const initials = initialsFromName(profile.name);

  const leaveToLanding = async () => {
    await signOut();
    router.replace('/signup');
  };

  const confirmDelete = () => {
    Alert.alert(
      'Delete account?',
      'This permanently removes your profile, Circle links, and Pulse. This can’t be undone.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: () => {
            void (async () => {
              setDeleting(true);
              try {
                const ok = await deleteAccount();
                if (ok) router.replace('/signup');
              } finally {
                setDeleting(false);
              }
            })();
          },
        },
      ]
    );
  };

  const changePhoto = async () => {
    const uri = await pickProfilePhoto();
    if (!uri) return;
    const { toShareablePhoto } = await import('@/lib/avatars');
    const share = (await toShareablePhoto(uri)) || uri;
    const ok = await updateProfile({ photo: share });
    showToast(ok ? 'Photo updated' : 'Could not save photo');
  };

  return (
    <View style={styles.screen}>
      <PremiumBackdrop />
      <ScrollView
      style={{ flex: 1, backgroundColor: 'transparent' }}
      contentContainerStyle={{
        paddingTop: insets.top + 8,
        paddingBottom: 130,
        paddingHorizontal: Spacing.lg,
      }}
      showsVerticalScrollIndicator={false}
    >
      <View style={styles.hero}>
        <Pressable onPress={() => void changePhoto()} style={styles.avatarHit}>
          <View style={styles.avatarRing}>
            <Avatar initials={initials} color={Colors.accent} size={84} glow photo={profile.photo} />
          </View>
          <View style={styles.cameraBadge}>
            <Ionicons name="camera" size={14} color={Colors.bg} />
          </View>
        </Pressable>
        <Text style={styles.name}>{profile.name.toUpperCase()}</Text>
        {profile.pronouns?.trim() ? (
          <Text style={styles.meta}>{profile.pronouns.trim()}</Text>
        ) : null}
        {isFounderUser({ name: profile.name, phone: account.phone }) ? (
          <View style={{ marginTop: 8 }}>
            <FoundersBadge />
          </View>
        ) : null}
        {profileWorkLine(profile) ? (
          <Text style={styles.meta}>{profileWorkLine(profile)}</Text>
        ) : null}
        <View style={styles.interestRow}>
          {profile.interests.map((i) => (
            <View key={i} style={styles.interest}>
              <Text style={styles.interestText}>{i}</Text>
            </View>
          ))}
        </View>
        <View style={styles.stats}>
          <Stat value={String(NETWORK_STATS.direct)} label="Direct" />
          <View style={styles.statDivider} />
          <Stat value={String(NETWORK_STATS.extended)} label="Extended" />
          <View style={styles.statDivider} />
          <Stat value={String(saved.length)} label="Saved" />
        </View>
      </View>

      <MenuItem icon="people-outline" title="Orbit" onPress={() => router.push('/')} />
      <MenuItem icon="bookmark-outline" title="Saved" onPress={() => router.push('/saved')} />
      <MenuItem
        icon="briefcase-outline"
        title="Edit profile"
        onPress={() => router.push('/edit-profile')}
      />
      <MenuItem
        icon="shield-outline"
        title="Privacy"
        onPress={() => router.push('/privacy-settings')}
      />
      <MenuItem
        icon="notifications-outline"
        title="Notifications"
        onPress={() => router.push('/notification-settings')}
      />
      <MenuItem icon="help-circle-outline" title="Tour" onPress={startTour} />
      <MenuItem
        icon="bug-outline"
        title="Report a bug"
        onPress={() => router.push('/report-bug')}
      />
      <MenuItem
        icon="document-text-outline"
        title="Privacy Policy"
        onPress={() => router.push('/privacy')}
      />
      <MenuItem
        icon="reader-outline"
        title="Terms of Use"
        onPress={() => router.push('/terms')}
      />

      <Pressable
        onPress={leaveToLanding}
        style={({ pressed }) => [styles.leaveBtn, pressed && { opacity: 0.85 }]}
      >
        <Text style={styles.leaveBtnTxt}>{demoMode ? 'Leave demo' : 'Sign out'}</Text>
      </Pressable>
      {!demoMode ? (
        <Pressable
          onPress={confirmDelete}
          disabled={deleting}
          style={({ pressed }) => [styles.deleteBtn, pressed && { opacity: 0.85 }]}
        >
          <Text style={styles.deleteBtnTxt}>{deleting ? 'Deleting…' : 'Delete account'}</Text>
        </Pressable>
      ) : null}
    </ScrollView>
    </View>
  );
}

function Stat({ value, label }: { value: string; label: string }) {
  return (
    <View style={{ alignItems: 'center', flex: 1 }}>
      <Text style={styles.statValue}>{value}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

function MenuItem({
  icon,
  title,
  onPress,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  onPress: () => void;
}) {
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [styles.menu, pressed && { opacity: 0.8 }]}>
      <View style={styles.menuIcon}>
        <Ionicons name={icon} size={18} color={Colors.accent} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={styles.menuTitle}>{title}</Text>
      </View>
      <Ionicons name="chevron-forward" size={16} color={Colors.textMuted} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.bg },
  hero: { alignItems: 'center', marginBottom: 22 },
  avatarHit: { position: 'relative' },
  avatarRing: {
    borderRadius: 48,
    borderWidth: 2,
    borderColor: 'rgba(214,180,119,0.55)',
    padding: 3,
    shadowColor: Colors.accent,
    shadowOpacity: 0.55,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 0 },
  },
  cameraBadge: {
    position: 'absolute',
    right: 0,
    bottom: 0,
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: Colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: Colors.bg,
  },
  name: {
    ...Typography.titleSm,
    letterSpacing: 0.8,
    marginTop: 14,
    textAlign: 'center',
  },
  leaveBtn: {
    marginTop: 22,
    paddingVertical: 14,
    borderRadius: Radii.full,
    borderWidth: 1,
    borderColor: 'rgba(248,250,252,0.2)',
    backgroundColor: 'rgba(248,250,252,0.06)',
    alignItems: 'center',
  },
  leaveBtnTxt: {
    color: '#F8FAFC',
    fontFamily: Fonts.sansBold,
    fontSize: 14,
    letterSpacing: 0.2,
  },
  deleteBtn: {
    marginTop: 12,
    paddingVertical: 12,
    alignItems: 'center',
  },
  deleteBtnTxt: {
    color: '#F87171',
    fontFamily: Fonts.sansSemi,
    fontSize: 13,
  },
  meta: { ...Typography.meta, marginTop: 8, textAlign: 'center' },
  interestRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 8,
    marginTop: 14,
  },
  interest: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: Radii.full,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.bgCard,
  },
  interestText: { color: Colors.accent, fontFamily: Fonts.sansSemi, fontSize: 12 },
  stats: {
    flexDirection: 'row',
    marginTop: 20,
    width: '100%',
    backgroundColor: Colors.bgCard,
    borderRadius: Radii.lg,
    borderWidth: 1,
    borderColor: Colors.border,
    paddingVertical: 16,
  },
  statValue: { color: Colors.text, fontFamily: Fonts.sansBold, fontSize: 20 },
  statLabel: { ...Typography.caption, marginTop: 2 },
  statDivider: { width: 1, backgroundColor: Colors.border },
  menu: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Colors.border,
  },
  menuIcon: {
    width: 36,
    height: 36,
    borderRadius: 12,
    backgroundColor: Colors.accentSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  menuTitle: { color: Colors.text, fontFamily: Fonts.sansSemi, fontSize: 15 },
  menuSub: { ...Typography.caption, marginTop: 2 },
});
