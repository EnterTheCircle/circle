import React, { useState } from 'react';
import { Alert, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Glyph, GlyphName } from '@/components/Glyph';
import { Avatar } from '@/components/ui';
import { NETWORK_STATS, initialsFromName } from '@/constants/mockData';
import { Colors, Radii } from '@/constants/theme';
import { useApp } from '@/context/AppContext';
import { pickProfilePhoto } from '@/lib/pickProfilePhoto';
import { profileWorkLine } from '@/lib/profileDisplay';
import { useIsNarrowWeb } from '@/lib/useWebLayout';

export default function ProfileWeb() {
  const router = useRouter();
  const narrow = useIsNarrowWeb();
  const { profile, saved, updateProfile, showToast, demoMode, signOut, deleteAccount } =
    useApp();
  const [deleting, setDeleting] = useState(false);
  const initials = initialsFromName(profile.name);

  const leaveToLanding = async () => {
    await signOut();
    router.replace('/signup');
  };

  const confirmDelete = () => {
    const run = () => {
      void (async () => {
        setDeleting(true);
        try {
          const ok = await deleteAccount();
          if (ok) router.replace('/signup');
        } finally {
          setDeleting(false);
        }
      })();
    };
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      if (window.confirm('Delete your account permanently? This can’t be undone.')) run();
      return;
    }
    Alert.alert(
      'Delete account?',
      'This permanently removes your profile, Circle links, and Pulse. This can’t be undone.',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Delete', style: 'destructive', onPress: run },
      ]
    );
  };

  return (
    <ScrollView
      style={styles.page}
      contentContainerStyle={[styles.content, narrow && styles.contentNarrow]}
    >
      <Text style={styles.kicker}>Account</Text>
      <Text style={[styles.title, narrow && styles.titleNarrow]}>Profile</Text>

      <View style={[styles.layout, narrow && styles.layoutNarrow]}>
        <View style={[styles.hero, narrow && styles.heroNarrow]}>
          <Pressable
            onPress={() => {
              void (async () => {
                const uri = await pickProfilePhoto();
                if (!uri) return;
                const { toShareablePhoto } = await import('@/lib/avatars');
                const share = (await toShareablePhoto(uri)) || uri;
                const ok = await updateProfile({ photo: share });
                showToast(ok ? 'Photo updated' : 'Could not save photo');
              })();
            }}
            style={styles.avatarWrap}
          >
            <Avatar initials={initials} color={Colors.accent} size={96} glow photo={profile.photo} />
            <View style={styles.cameraBadge}>
              <Glyph name="camera" size={14} color="#fff" />
            </View>
          </Pressable>
          <View style={styles.nameRow}>
            <Text style={styles.name}>{profile.name}</Text>
          </View>
          {profile.pronouns?.trim() ? (
            <Text style={styles.meta}>{profile.pronouns.trim()}</Text>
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

        <View style={styles.menuCol}>
          <MenuItem icon="planet" title="Orbit" onPress={() => router.push('/')} />
          <MenuItem icon="bookmark" title="Saved" onPress={() => router.push('/saved')} />
          <MenuItem icon="edit" title="Edit profile" onPress={() => router.push('/edit-profile')} />
          <MenuItem icon="shield" title="Privacy" onPress={() => router.push('/privacy-settings')} />
          <MenuItem icon="bell" title="Notifications" onPress={() => router.push('/notification-settings')} />
          <MenuItem icon="bug" title="Report a bug" onPress={() => router.push('/report-bug')} />
          <MenuItem icon="bookmark" title="Privacy Policy" onPress={() => router.push('/privacy')} />
          <MenuItem icon="chart" title="Terms of Use" onPress={() => router.push('/terms')} />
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
        </View>
      </View>
    </ScrollView>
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
  icon: GlyphName;
  title: string;
  onPress: () => void;
}) {
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [styles.menu, pressed && { opacity: 0.85 }]}>
      <View style={styles.menuIcon}>
        <Glyph name={icon} size={18} color={Colors.accent} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={styles.menuTitle}>{title}</Text>
      </View>
      <View style={{ transform: [{ rotate: '180deg' }] }}>
        <Glyph name="chevron" size={16} color={Colors.textMuted} />
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: Colors.bg },
  content: { paddingHorizontal: 40, paddingTop: 32, paddingBottom: 48 },
  contentNarrow: { paddingHorizontal: 16, paddingTop: 16, paddingBottom: 110 },
  kicker: { color: Colors.accent, fontSize: 12, fontWeight: '800', letterSpacing: 1, textTransform: 'uppercase' },
  title: { color: Colors.text, fontSize: 36, fontWeight: '800', marginTop: 6, letterSpacing: -0.8, marginBottom: 28 },
  titleNarrow: { fontSize: 28, marginBottom: 18 },
  layout: { flexDirection: 'row', gap: 32, alignItems: 'flex-start' },
  layoutNarrow: { flexDirection: 'column', gap: 20 },
  hero: {
    width: 380,
    backgroundColor: Colors.bgCard,
    borderRadius: Radii.xl,
    borderWidth: 1,
    borderColor: Colors.borderStrong,
    padding: 28,
    alignItems: 'center',
  },
  heroNarrow: { width: '100%' },
  avatarWrap: { position: 'relative' },
  cameraBadge: {
    position: 'absolute',
    right: 2,
    bottom: 2,
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: Colors.accentStrong,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: Colors.bgCard,
  },
  changePhoto: { color: Colors.accent, fontSize: 12, fontWeight: '600', marginTop: 10 },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 16 },
  name: { color: Colors.text, fontSize: 24, fontWeight: '800' },
  first10k: {
    marginTop: 10,
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: 'rgba(167,139,250,0.18)',
    borderWidth: 1,
    borderColor: 'rgba(167,139,250,0.5)',
  },
  first10kText: {
    color: '#C4B5FD',
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.7,
    textTransform: 'uppercase',
  },
  quote: { color: Colors.textSecondary, fontStyle: 'italic', marginTop: 6 },
  meta: { color: Colors.textMuted, marginTop: 8, fontSize: 13, textAlign: 'center' },
  interestRow: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 8, marginTop: 14 },
  interest: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: Radii.full,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  interestText: { color: Colors.accent, fontSize: 12, fontWeight: '600' },
  stats: {
    flexDirection: 'row',
    marginTop: 20,
    width: '100%',
    backgroundColor: Colors.bgElevated,
    borderRadius: Radii.lg,
    borderWidth: 1,
    borderColor: Colors.border,
    paddingVertical: 16,
  },
  statValue: { color: Colors.text, fontSize: 20, fontWeight: '700' },
  statLabel: { color: Colors.textMuted, fontSize: 11, marginTop: 2 },
  statDivider: { width: 1, backgroundColor: Colors.border },
  menuCol: { flex: 1, maxWidth: 560 },
  menu: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 16,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Colors.border,
  },
  menuIcon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: Colors.accentSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  menuTitle: { color: Colors.text, fontSize: 16, fontWeight: '600' },
  menuSub: { color: Colors.textMuted, fontSize: 13, marginTop: 2 },
  leaveBtn: {
    marginTop: 22,
    paddingVertical: 14,
    borderRadius: Radii.full,
    borderWidth: 1,
    borderColor: 'rgba(248,250,252,0.2)',
    backgroundColor: 'rgba(248,250,252,0.06)',
    alignItems: 'center',
  },
  leaveBtnTxt: { color: '#F8FAFC', fontWeight: '800', fontSize: 14 },
  deleteBtn: { marginTop: 12, paddingVertical: 10, alignItems: 'center' },
  deleteBtnTxt: { color: '#F87171', fontWeight: '700', fontSize: 13 },
  verifyTitle: { color: Colors.text, fontSize: 16, fontWeight: '800', marginTop: 10 },
  verifyBody: { color: Colors.textSecondary, marginTop: 6, lineHeight: 20 },
});
