import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  AppState,
  FlatList,
  KeyboardAvoidingView,
  Linking,
  Modal,
  Platform,
  Pressable,
  Share,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { PrimaryButton } from '@/components/ui';
import { ADD_COPY } from '@/constants/addCopy';
import { Colors, Fonts, Radii, Spacing } from '@/constants/theme';
import { useApp } from '@/context/AppContext';
import { api, apiEnabled } from '@/lib/api';
import { getApiToken } from '@/lib/circleAuth';
import {
  contactToPerson,
  loadDeviceContacts,
  requestMoreContactsAccess,
  type ContactsAccessPrivileges,
  type DeviceContact,
} from '@/lib/deviceContacts';
import { APP_STORE_URL, downloadShareMessage } from '@/lib/joinUrl';

type MatchInfo = { userId: string; name: string; email?: string };

export default function ConnectContactsScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { softAddKnown, isKnown, registerInvite, showToast, updateAccount } = useApp();

  const [loading, setLoading] = useState(true);
  const [permission, setPermission] = useState<'granted' | 'denied' | 'undetermined'>('undetermined');
  const [accessPrivileges, setAccessPrivileges] =
    useState<ContactsAccessPrivileges>('unknown');
  const [contacts, setContacts] = useState<DeviceContact[]>([]);
  const [query, setQuery] = useState('');
  const [matches, setMatches] = useState<Record<string, MatchInfo>>({});
  const [picked, setPicked] = useState<DeviceContact | null>(null);
  const [showExplainer, setShowExplainer] = useState(false);

  const refresh = useCallback(async () => {
    setLoading(true);
    const res = await loadDeviceContacts();
    setPermission(res.permission);
    setAccessPrivileges(res.accessPrivileges);
    setContacts(res.contacts);
    if (res.permission === 'granted') {
      updateAccount({ contactsPermission: 'granted' });
    } else if (res.permission === 'denied') {
      updateAccount({ contactsPermission: 'denied' });
    }
    if (res.error) showToast(res.error);

    // Match emails to Circle members when API is up
    if (res.permission === 'granted' && res.contacts.length && apiEnabled) {
      const emails = Array.from(
        new Set(res.contacts.flatMap((c) => c.emails).filter(Boolean))
      ).slice(0, 200);
      if (emails.length) {
        const token = (await getApiToken()) || undefined;
        const matched = await api.matchContacts({ emails }, token);
        if (matched.ok && matched.matches) {
          const byEmail: Record<string, MatchInfo> = {};
          for (const m of matched.matches) {
            if (m.email) byEmail[m.email.toLowerCase()] = m;
          }
          const byContact: Record<string, MatchInfo> = {};
          for (const c of res.contacts) {
            for (const e of c.emails) {
              if (byEmail[e]) {
                byContact[c.id] = byEmail[e];
                break;
              }
            }
          }
          setMatches(byContact);
        }
      }
    }
    setLoading(false);
  }, [showToast, updateAccount]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  // Re-read after returning from iOS Settings.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') void refresh();
    });
    return () => sub.remove();
  }, [refresh]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return contacts;
    // Digits-only phone match; empty digits must NOT match every contact
    // (`'555'.includes('')` is always true in JS — that broke name search).
    const digits = q.replace(/\D/g, '');
    return contacts.filter((c) => {
      if (c.name.toLowerCase().includes(q)) return true;
      if (c.emails.some((e) => e.toLowerCase().includes(q))) return true;
      if (
        digits.length >= 2 &&
        c.phones.some((p) => p.replace(/\D/g, '').includes(digits))
      ) {
        return true;
      }
      return false;
    });
  }, [contacts, query]);

  const openChooser = (c: DeviceContact) => {
    setPicked(c);
    setShowExplainer(true);
  };

  const onKnowThem = () => {
    if (!picked) return;
    const match = matches[picked.id];
    if (!match) {
      showToast('They’re not on Circle yet — Send invite instead');
      return;
    }
    if (isKnown(match.userId)) {
      showToast(`Already in ${ADD_COPY.knownLayer}`);
      setShowExplainer(false);
      return;
    }
    // Direct add → Known only (never a Circle edge).
    softAddKnown(contactToPerson(picked, match.userId));
    setShowExplainer(false);
    setPicked(null);
  };

  const onSendInvite = async () => {
    if (!picked) return;
    const inviteId = `invite:${picked.id}`;
    // Lands in Known locally; server records invite without Circle edge.
    registerInvite(inviteId, picked.name);
    if (apiEnabled) {
      const token = (await getApiToken()) || undefined;
      void api.createInvite(
        { inviteeId: inviteId, inviteeName: picked.name, joinUrl: APP_STORE_URL },
        token
      );
    }
    const message = downloadShareMessage(picked.firstName);
    try {
      if (Platform.OS === 'web' && typeof navigator !== 'undefined' && navigator.share) {
        await navigator.share({ title: 'Circle', text: message, url: APP_STORE_URL });
      } else {
        await Share.share({ message, url: APP_STORE_URL });
      }
    } catch {
      /* share cancelled */
    }
    setShowExplainer(false);
    setPicked(null);
  };

  const onAddToCircle = () => {
    setShowExplainer(false);
    setPicked(null);
    router.push('/connect');
  };

  const onShareMoreContacts = async () => {
    setLoading(true);
    const added = await requestMoreContactsAccess();
    if (added.length) {
      setContacts((prev) => {
        const byId = new Map(prev.map((c) => [c.id, c]));
        for (const c of added) byId.set(c.id, c);
        return Array.from(byId.values());
      });
    }
    await refresh();
  };

  const pickedOnApp = picked ? Boolean(matches[picked.id]) : false;
  const limitedEmpty =
    permission === 'granted' &&
    contacts.length === 0 &&
    (accessPrivileges === 'limited' || accessPrivileges === 'unknown');

  return (
    <KeyboardAvoidingView
      style={[styles.screen, { paddingTop: insets.top + 8 }]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      keyboardVerticalOffset={Math.max(insets.top, 8)}
    >
      <View style={styles.top}>
        <Pressable onPress={() => router.back()} hitSlop={10}>
          <Ionicons name="chevron-back" size={24} color={Colors.text} />
        </Pressable>
        <Text style={styles.title}>Contacts</Text>
        <View style={{ width: 24 }} />
      </View>

      <View style={styles.search}>
        <Ionicons name="search" size={16} color={Colors.textMuted} />
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder="Search name or number"
          placeholderTextColor={Colors.textMuted}
          style={styles.searchInput}
          autoCorrect={false}
          autoCapitalize="none"
          clearButtonMode="while-editing"
          returnKeyType="search"
        />
        {query.length > 0 && Platform.OS !== 'ios' ? (
          <Pressable onPress={() => setQuery('')} hitSlop={8}>
            <Ionicons name="close-circle" size={16} color={Colors.textMuted} />
          </Pressable>
        ) : null}
      </View>

      {loading ? (
        <ActivityIndicator color={Colors.accent} style={{ marginTop: 40 }} />
      ) : permission !== 'granted' ? (
        <View style={styles.empty}>
          <Text style={styles.emptyTitle}>Contacts access needed</Text>
          <PrimaryButton title="Allow" onPress={() => void refresh()} />
          {Platform.OS !== 'web' ? (
            <Pressable onPress={() => void Linking.openSettings()} style={{ marginTop: 12 }}>
              <Text style={styles.link}>Open Settings</Text>
            </Pressable>
          ) : null}
        </View>
      ) : (
        <FlatList
          data={filtered}
          keyExtractor={(item) => item.id}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          contentContainerStyle={{ paddingBottom: insets.bottom + 40 }}
          ListHeaderComponent={
            <Text style={styles.count}>
              {filtered.length} · {Object.keys(matches).length} on Circle
            </Text>
          }
          renderItem={({ item }) => {
            const onApp = Boolean(matches[item.id]);
            const already = onApp && isKnown(matches[item.id].userId);
            return (
              <Pressable
                style={styles.row}
                onPress={() => openChooser(item)}
                disabled={already}
              >
                <View style={styles.avatar}>
                  <Text style={styles.avatarTxt}>
                    {(item.firstName[0] || '?').toUpperCase()}
                  </Text>
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.name}>{item.name}</Text>
                  <Text style={styles.meta}>
                    {already
                      ? `Already in ${ADD_COPY.knownLayer}`
                      : onApp
                        ? 'On Circle'
                        : 'Not on Circle yet'}
                  </Text>
                </View>
                <Text style={styles.actionHint}>
                  {already ? '✓' : onApp ? ADD_COPY.rowAdd : ADD_COPY.sendInvite}
                </Text>
              </Pressable>
            );
          }}
          ListEmptyComponent={
            <View style={styles.empty}>
              <Text style={styles.emptyTitle}>
                {limitedEmpty ? 'Choose contacts to share' : 'No contacts found'}
              </Text>
              <Text style={styles.emptyBody}>
                {limitedEmpty
                  ? 'iOS granted limited access, but none are selected for Circle yet.'
                  : 'We couldn’t read any contacts from this device.'}
              </Text>
              {limitedEmpty ? (
                <PrimaryButton title="Share contacts" onPress={() => void onShareMoreContacts()} />
              ) : (
                <PrimaryButton title="Try again" onPress={() => void refresh()} />
              )}
              {Platform.OS !== 'web' ? (
                <Pressable onPress={() => void Linking.openSettings()} style={{ marginTop: 12 }}>
                  <Text style={styles.link}>Open Settings</Text>
                </Pressable>
              ) : null}
            </View>
          }
        />
      )}

      <Modal visible={showExplainer} transparent animationType="fade">
        <Pressable style={styles.scrim} onPress={() => setShowExplainer(false)}>
          <Pressable style={styles.sheet} onPress={(e) => e.stopPropagation()}>
            <Text style={styles.sheetKicker}>{ADD_COPY.explainerTitle}</Text>
            <Text style={styles.sheetTitle}>{picked?.name}</Text>

            {pickedOnApp ? (
              <>
                <Option
                  title={ADD_COPY.knowThem}
                  body={ADD_COPY.knowThemBlurb}
                  onPress={onKnowThem}
                />
                <Option
                  title={ADD_COPY.addToCircle}
                  body={ADD_COPY.addToCircleBlurb}
                  onPress={onAddToCircle}
                />
              </>
            ) : (
              <Option
                title={ADD_COPY.sendInvite}
                body={ADD_COPY.sendInviteBlurb}
                onPress={() => void onSendInvite()}
              />
            )}
          </Pressable>
        </Pressable>
      </Modal>
    </KeyboardAvoidingView>
  );
}

function Option({
  title,
  body,
  onPress,
}: {
  title: string;
  body: string;
  onPress: () => void;
}) {
  return (
    <Pressable style={styles.option} onPress={onPress}>
      <Text style={styles.optionTitle}>{title}</Text>
      <Text style={styles.optionBody}>{body}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.bg, paddingHorizontal: Spacing.lg },
  top: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  title: {
    color: Colors.text,
    fontFamily: Fonts.serifBold,
    fontSize: 20,
  },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderColor: Colors.borderStrong,
    backgroundColor: Colors.bgElevated,
    borderRadius: Radii.full,
    paddingHorizontal: 14,
    paddingVertical: 10,
    marginBottom: 8,
  },
  searchInput: { flex: 1, color: Colors.text, fontSize: 15 },
  count: { color: Colors.textMuted, fontSize: 12, marginBottom: 8, marginTop: 4 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Colors.border,
  },
  avatar: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: Colors.accentSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarTxt: { color: Colors.accent, fontWeight: '800' },
  name: { color: Colors.text, fontSize: 15, fontWeight: '700' },
  meta: { color: Colors.textMuted, fontSize: 12, marginTop: 2 },
  actionHint: { color: Colors.accent, fontSize: 12, fontWeight: '700', maxWidth: 90, textAlign: 'right' },
  empty: { marginTop: 40, gap: 10, alignItems: 'center', paddingHorizontal: 12 },
  emptyTitle: { color: Colors.text, fontSize: 18, fontWeight: '800' },
  emptyBody: { color: Colors.textSecondary, textAlign: 'center', lineHeight: 20 },
  link: { color: Colors.accent, fontWeight: '700' },
  scrim: {
    flex: 1,
    backgroundColor: 'rgba(20,18,16,0.78)',
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: Colors.bgElevated,
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    borderWidth: 1,
    borderColor: Colors.borderStrong,
    padding: 20,
    gap: 10,
  },
  sheetKicker: {
    color: Colors.accent,
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1,
    textTransform: 'uppercase',
  },
  sheetTitle: { color: Colors.text, fontFamily: Fonts.serif, fontSize: 22 },
  sheetLead: { color: Colors.textSecondary, marginBottom: 4 },
  option: {
    borderWidth: 1,
    borderColor: Colors.borderStrong,
    backgroundColor: Colors.bgCard,
    borderRadius: Radii.lg,
    padding: 14,
    gap: 4,
  },
  optionTitle: { color: Colors.accent, fontWeight: '800', fontSize: 15 },
  optionBody: { color: Colors.textSecondary, fontSize: 13, lineHeight: 18 },
  hint: { color: Colors.textMuted, fontSize: 12, lineHeight: 17 },
});
