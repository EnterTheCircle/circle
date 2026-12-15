import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  AppState,
  FlatList,
  KeyboardAvoidingView,
  Linking,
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
import { referralShareMessage } from '@/lib/joinUrl';

type MatchInfo = { userId: string; name: string; email?: string; phoneKey?: string };

/**
 * Contacts → multi-select Known (default).
 * Invite is separate: soft-add + personal referral link (you land on their Known).
 */
export default function ConnectContactsScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { confirmAddKnownPeople, isKnown, registerInvite, showToast, updateAccount, refreshNetwork } =
    useApp();

  const [loading, setLoading] = useState(true);
  const [permission, setPermission] = useState<'granted' | 'denied' | 'undetermined'>('undetermined');
  const [accessPrivileges, setAccessPrivileges] =
    useState<ContactsAccessPrivileges>('unknown');
  const [contacts, setContacts] = useState<DeviceContact[]>([]);
  const [query, setQuery] = useState('');
  const [matches, setMatches] = useState<Record<string, MatchInfo>>({});
  const [selected, setSelected] = useState<Record<string, true>>({});
  const [busy, setBusy] = useState(false);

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

    if (res.permission === 'granted' && res.contacts.length && apiEnabled) {
      const emails = Array.from(
        new Set(res.contacts.flatMap((c) => c.emails).filter(Boolean))
      ).slice(0, 200);
      const phones = Array.from(
        new Set(
          res.contacts.flatMap((c) => c.phones).filter((p) => String(p).replace(/\D/g, '').length >= 10)
        )
      ).slice(0, 200);
      if (emails.length || phones.length) {
        const token = (await getApiToken()) || undefined;
        const matched = await api.matchContacts({ emails, phones }, token);
        if (matched.ok && matched.matches) {
          const byEmail: Record<string, MatchInfo> = {};
          const byPhone: Record<string, MatchInfo> = {};
          for (const m of matched.matches) {
            if (m.email) byEmail[m.email.toLowerCase()] = m;
            if (m.phoneKey) byPhone[m.phoneKey] = m;
          }
          const phoneKey = (raw: string) => {
            let d = String(raw || '').replace(/\D/g, '');
            if (d.length === 11 && d.startsWith('1')) d = d.slice(1);
            return d.length > 10 ? d.slice(-10) : d;
          };
          const byContact: Record<string, MatchInfo> = {};
          for (const c of res.contacts) {
            for (const e of c.emails) {
              if (byEmail[e]) {
                byContact[c.id] = byEmail[e];
                break;
              }
            }
            if (byContact[c.id]) continue;
            for (const p of c.phones) {
              const key = phoneKey(p);
              if (key && byPhone[key]) {
                byContact[c.id] = byPhone[key];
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

  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') void refresh();
    });
    return () => sub.remove();
  }, [refresh]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return contacts;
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

  const selectable = useMemo(
    () =>
      filtered.filter((c) => {
        const match = matches[c.id];
        if (match && isKnown(match.userId)) return false;
        return true;
      }),
    [filtered, matches, isKnown]
  );

  const selectedList = useMemo(
    () => selectable.filter((c) => selected[c.id]),
    [selectable, selected]
  );
  const selectedCount = selectedList.length;
  const allSelected = selectable.length > 0 && selectedCount === selectable.length;

  const toggle = (c: DeviceContact) => {
    const match = matches[c.id];
    if (match && isKnown(match.userId)) return;
    setSelected((prev) => {
      const next = { ...prev };
      if (next[c.id]) delete next[c.id];
      else next[c.id] = true;
      return next;
    });
  };

  const toggleAll = () => {
    if (allSelected) {
      setSelected({});
      return;
    }
    const next: Record<string, true> = {};
    for (const c of selectable) next[c.id] = true;
    setSelected(next);
  };

  const peopleFromContacts = (list: DeviceContact[]) =>
    list.map((c) => {
      const match = matches[c.id];
      return contactToPerson(c, match?.userId);
    });

  const onAddKnown = () => {
    if (!selectedList.length || busy) return;
    const withPhoneOrMatch = selectedList.filter((c) => {
      if (matches[c.id]) return true;
      return c.phones.some((p) => String(p).replace(/\D/g, '').length >= 10);
    });
    if (!withPhoneOrMatch.length) {
      showToast('Need a phone number to save as Known');
      return;
    }
    const n = confirmAddKnownPeople(peopleFromContacts(withPhoneOrMatch));
    setSelected({});
    void refreshNetwork();
    showToast(n > 0 ? `Added ${n} to Known` : 'Already in Known');
  };

  const onInvite = async () => {
    if (!selectedList.length || busy) return;
    setBusy(true);
    try {
      // Soft-add first (phone pending / match) so join notify + mutual path work.
      confirmAddKnownPeople(peopleFromContacts(selectedList));

      let referralCode = '';
      if (apiEnabled) {
        const auth = await getApiToken();
        if (auth) {
          const ref = await api.referralGet(auth);
          if (ref.ok && ref.code) referralCode = ref.code;
          for (const c of selectedList) {
            const inviteId = `invite:${c.id}`;
            registerInvite(inviteId, c.name);
            void api.createInvite(
              {
                inviteeId: inviteId,
                inviteeName: c.name,
                joinUrl: referralCode ? `mycircle://join/${referralCode}` : undefined,
              },
              auth
            );
          }
        }
      }

      const first = selectedList[0]?.firstName;
      const message = referralShareMessage(
        referralCode,
        selectedList.length === 1 ? first : undefined
      );
      try {
        if (Platform.OS === 'web' && typeof navigator !== 'undefined' && navigator.share) {
          await navigator.share({ title: 'Circle', text: message });
        } else {
          await Share.share({ message });
        }
      } catch {
        /* cancelled */
      }
      setSelected({});
      void refreshNetwork();
      showToast(
        selectedList.length === 1
          ? `Invite ready · ${first} saved as Known`
          : `Invite ready · ${selectedList.length} saved as Known`
      );
    } finally {
      setBusy(false);
    }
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

  const limitedEmpty =
    permission === 'granted' &&
    contacts.length === 0 &&
    (accessPrivileges === 'limited' || accessPrivileges === 'unknown');

  const onCircleCount = useMemo(() => Object.keys(matches).length, [matches]);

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
        {permission === 'granted' && selectable.length > 0 ? (
          <Pressable onPress={toggleAll} hitSlop={8}>
            <Text style={styles.selectAll}>{allSelected ? 'Clear' : 'All'}</Text>
          </Pressable>
        ) : (
          <View style={{ width: 36 }} />
        )}
      </View>

      <View style={styles.search}>
        <Ionicons name="search" size={16} color={Colors.textMuted} />
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder="Search"
          placeholderTextColor={Colors.textMuted}
          style={styles.searchInput}
          autoCorrect={false}
          autoCapitalize="none"
          clearButtonMode="while-editing"
          returnKeyType="search"
          maxLength={40}
        />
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
        <>
          <FlatList
            data={filtered}
            keyExtractor={(item) => item.id}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
            contentContainerStyle={{ paddingBottom: insets.bottom + (selectedCount ? 108 : 40) }}
            ListHeaderComponent={
              <Text style={styles.count}>
                {filtered.length}
                {onCircleCount ? ` · ${onCircleCount} on Circle` : ''}
              </Text>
            }
            renderItem={({ item }) => {
              const match = matches[item.id];
              const already = match ? isKnown(match.userId) : false;
              const onApp = Boolean(match);
              const isOn = !!selected[item.id];
              return (
                <Pressable
                  style={[styles.row, isOn && styles.rowOn]}
                  onPress={() => toggle(item)}
                  disabled={already}
                >
                  <View style={[styles.check, isOn && styles.checkOn, already && styles.checkDone]}>
                    {already || isOn ? (
                      <Ionicons
                        name="checkmark"
                        size={14}
                        color={already ? Colors.textMuted : Colors.bg}
                      />
                    ) : null}
                  </View>
                  <View style={styles.avatar}>
                    <Text style={styles.avatarTxt}>
                      {(item.firstName[0] || '?').toUpperCase()}
                    </Text>
                  </View>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={styles.name} numberOfLines={1}>
                      {item.name}
                    </Text>
                    {already || onApp ? (
                      <Text style={styles.meta}>{already ? 'Known' : 'On Circle'}</Text>
                    ) : null}
                  </View>
                </Pressable>
              );
            }}
            ListEmptyComponent={
              <View style={styles.empty}>
                <Text style={styles.emptyTitle}>
                  {limitedEmpty ? 'Choose contacts to share' : 'No contacts found'}
                </Text>
                {limitedEmpty ? (
                  <PrimaryButton title="Share contacts" onPress={() => void onShareMoreContacts()} />
                ) : (
                  <PrimaryButton title="Try again" onPress={() => void refresh()} />
                )}
              </View>
            }
          />

          {selectedCount > 0 ? (
            <View style={[styles.bar, { paddingBottom: Math.max(insets.bottom, 12) }]}>
              <Text style={styles.barCount}>{selectedCount} selected</Text>
              <View style={styles.barActions}>
                <Pressable
                  style={[styles.barBtn, styles.barBtnGhost]}
                  onPress={() => void onInvite()}
                  disabled={busy}
                >
                  <Text style={styles.barBtnGhostTxt}>Invite</Text>
                </Pressable>
                <Pressable
                  style={[styles.barBtn, styles.barBtnPrimary]}
                  onPress={onAddKnown}
                  disabled={busy}
                >
                  <Text style={styles.barBtnPrimaryTxt}>Add to Known</Text>
                </Pressable>
              </View>
            </View>
          ) : null}
        </>
      )}
    </KeyboardAvoidingView>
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
  selectAll: {
    color: Colors.accent,
    fontFamily: Fonts.sansSemi,
    fontSize: 14,
  },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(244,240,232,0.12)',
    backgroundColor: Colors.bgElevated,
    borderRadius: Radii.full,
    paddingHorizontal: 14,
    paddingVertical: 10,
    marginBottom: 4,
  },
  searchInput: { flex: 1, color: Colors.text, fontSize: 15 },
  count: { color: Colors.textMuted, fontSize: 12, marginBottom: 6, marginTop: 8 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 11,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Colors.border,
  },
  rowOn: {
    backgroundColor: 'rgba(214,180,119,0.06)',
  },
  check: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 1.5,
    borderColor: 'rgba(244,240,232,0.28)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkOn: {
    backgroundColor: Colors.accent,
    borderColor: Colors.accent,
  },
  checkDone: {
    backgroundColor: 'transparent',
    borderColor: 'rgba(244,240,232,0.18)',
  },
  avatar: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: Colors.accentSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarTxt: { color: Colors.accent, fontFamily: Fonts.sansBold, fontSize: 13 },
  name: { color: Colors.text, fontSize: 15, fontFamily: Fonts.sansSemi },
  meta: { color: Colors.textMuted, fontSize: 11, marginTop: 1 },
  empty: { marginTop: 40, gap: 10, alignItems: 'center', paddingHorizontal: 12 },
  emptyTitle: { color: Colors.text, fontSize: 17, fontFamily: Fonts.sansSemi },
  link: { color: Colors.accent, fontFamily: Fonts.sansSemi },
  bar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingTop: 12,
    paddingHorizontal: Spacing.lg,
    backgroundColor: 'rgba(12,11,10,0.96)',
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'rgba(244,240,232,0.1)',
    gap: 10,
  },
  barCount: {
    color: Colors.textMuted,
    fontSize: 12,
    fontFamily: Fonts.sansSemi,
  },
  barActions: { flexDirection: 'row', gap: 10 },
  barBtn: {
    flex: 1,
    borderRadius: Radii.full,
    paddingVertical: 14,
    alignItems: 'center',
  },
  barBtnGhost: {
    borderWidth: 1,
    borderColor: 'rgba(214,180,119,0.35)',
  },
  barBtnGhostTxt: {
    color: Colors.accent,
    fontFamily: Fonts.sansSemi,
    fontSize: 14,
  },
  barBtnPrimary: {
    backgroundColor: Colors.accent,
  },
  barBtnPrimaryTxt: {
    color: Colors.bg,
    fontFamily: Fonts.sansBold,
    fontSize: 14,
  },
});
