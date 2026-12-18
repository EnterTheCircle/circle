import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  AppState,
  FlatList,
  KeyboardAvoidingView,
  Linking,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { BackArrow, PrimaryButton } from '@/components/ui';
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
import { MAX_KNOWN, phoneKey10 } from '@/lib/heldPeople';
type MatchInfo = { userId: string; name: string; email?: string; phoneKey?: string; addedYou?: boolean };
type KnownBy = { userId: string; name: string; phoneKey?: string };
type AddedRow = {
  key: string;
  userId: string;
  name: string;
  firstName: string;
  contact?: DeviceContact;
};
const MATCH_CHUNK = 200;

function chunks<T>(list: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size));
  return out;
}

/**
 * Contacts → multi-select Known (default).
 * Invite is separate: soft-add + personal referral link (you land on their Known).
 */
export default function ConnectContactsScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { confirmAddKnownPeople, heldAs, showToast, updateAccount, account, knownPeople } = useApp();

  const [loading, setLoading] = useState(true);
  const [permission, setPermission] = useState<'granted' | 'denied' | 'undetermined'>('undetermined');
  const [accessPrivileges, setAccessPrivileges] =
    useState<ContactsAccessPrivileges>('unknown');
  const [contacts, setContacts] = useState<DeviceContact[]>([]);
  const [query, setQuery] = useState('');
  const [matches, setMatches] = useState<Record<string, MatchInfo>>({});
  const [selected, setSelected] = useState<Record<string, true>>({});
  const [busy, setBusy] = useState(false);
  const [addingBackId, setAddingBackId] = useState<string | null>(null);
  const [notice, setNotice] = useState('');
  const [knownBy, setKnownBy] = useState<KnownBy[]>([]);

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

    const token = apiEnabled ? (await getApiToken()) || undefined : undefined;
    if (token) {
      void api.knownBy(token).then((r) => {
        if (r.ok && r.people) setKnownBy(r.people);
      });
    }
    if (res.permission === 'granted' && res.contacts.length && token) {
      const emails = Array.from(new Set(res.contacts.flatMap((c) => c.emails).filter(Boolean)));
      const phones = Array.from(
        new Set(
          res.contacts.flatMap((c) => c.phones).filter((p) => String(p).replace(/\D/g, '').length >= 10)
        )
      );
      if (emails.length || phones.length) {
        const emailChunks = chunks(emails, MATCH_CHUNK);
        const phoneChunks = chunks(phones, MATCH_CHUNK);
        const calls = Math.max(emailChunks.length, phoneChunks.length);
        const results = await Promise.all(
          Array.from({ length: calls }, (_, i) =>
            api.matchContacts({ emails: emailChunks[i] || [], phones: phoneChunks[i] || [] }, token)
          )
        );
        const all = results.flatMap((r) => (r.ok && r.matches ? r.matches : []));
        const matched = { ok: true, matches: all };
        if (matched.ok && matched.matches.length) {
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
    queueMicrotask(() => {
      void refresh();
    });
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

  const heldFor = useCallback(
    (c: DeviceContact) => {
      const own = phoneKey10(account.phone);
      if (own && c.phones.some((p) => phoneKey10(p) === own)) return 'self' as const;
      const match = matches[c.id];
      return heldAs(match?.userId || `contact:${c.id}`, c.phones);
    },
    [account.phone, heldAs, matches]
  );

  const knownByIds = useMemo(() => new Set(knownBy.map((k) => k.userId)), [knownBy]);

  /** Everyone who put you in Known, contacts first, then members not in your phone. */
  const addedYou = useMemo(() => {
    const q = query.trim().toLowerCase();
    const rows: AddedRow[] = [];
    const seen = new Set<string>();
    for (const c of filtered) {
      const m = matches[c.id];
      if (!m || heldFor(c)) continue;
      if (!m.addedYou && !knownByIds.has(m.userId)) continue;
      if (seen.has(m.userId)) continue;
      seen.add(m.userId);
      rows.push({ key: c.id, userId: m.userId, name: c.name, firstName: c.firstName, contact: c });
    }
    for (const k of knownBy) {
      if (seen.has(k.userId) || heldAs(k.userId, k.phoneKey ? [k.phoneKey] : [])) continue;
      if (q && !k.name.toLowerCase().includes(q)) continue;
      seen.add(k.userId);
      const first = k.name.trim().split(/\s+/)[0] || k.name;
      rows.push({ key: `u:${k.userId}`, userId: k.userId, name: k.name, firstName: first });
    }
    return rows;
  }, [filtered, matches, heldFor, knownBy, knownByIds, heldAs, query]);
  const addedYouUserIds = useMemo(() => new Set(addedYou.map((r) => r.userId)), [addedYou]);

  const mainList = useMemo(
    () =>
      filtered.filter((c) => {
        const m = matches[c.id];
        return !(m && addedYouUserIds.has(m.userId));
      }),
    [filtered, matches, addedYouUserIds]
  );

  const selectable = useMemo(
    () => mainList.filter((c) => !heldFor(c)),
    [mainList, heldFor]
  );

  const selectedList = useMemo(
    () => selectable.filter((c) => selected[c.id]),
    [selectable, selected]
  );
  const selectedCount = selectedList.length;
  const room = Math.max(0, MAX_KNOWN - knownPeople.length);
  const allTarget = Math.min(selectable.length, room);
  const allSelected = allTarget > 0 && selectedCount >= allTarget;

  const toggle = (c: DeviceContact) => {
    if (heldFor(c)) return;
    if (!selected[c.id] && selectedCount >= room) {
      showToast(`Known holds ${MAX_KNOWN} people`);
      return;
    }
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
    if (!room) {
      showToast(`Known is full · ${MAX_KNOWN} people max`);
      return;
    }
    const next: Record<string, true> = {};
    for (const c of selectable.slice(0, room)) next[c.id] = true;
    setSelected(next);
    if (selectable.length > room) showToast(`Selected ${room} · Known holds ${MAX_KNOWN}`);
  };

  const peopleFromContacts = (list: DeviceContact[]) =>
    list.map((c) => {
      const match = matches[c.id];
      return contactToPerson(c, match?.userId);
    });

  const onAddBack = async (row: AddedRow) => {
    if (busy || addingBackId) return;
    setAddingBackId(row.key);
    setNotice('');
    try {
      const contact: DeviceContact = row.contact || {
        id: row.key,
        name: row.name,
        firstName: row.firstName,
        lastName: '',
        emails: [],
        phones: [],
      };
      const n = await confirmAddKnownPeople([contactToPerson(contact, row.userId)]);
      if (n > 0) {
        setKnownBy((prev) => prev.filter((k) => k.userId !== row.userId));
        if (row.contact) {
          const id = row.contact.id;
          setMatches((prev) => {
            const current = prev[id];
            if (!current) return prev;
            return { ...prev, [id]: { ...current, addedYou: false } };
          });
        }
        return;
      }
      const message = 'Could not add them back';
      showToast(message);
      setNotice(message);
    } finally {
      setAddingBackId(null);
    }
  };

  const onAddKnown = async () => {
    if (!selectedList.length || busy) return;
    const withPhoneOrMatch = selectedList.filter((c) => {
      if (matches[c.id]) return true;
      return c.phones.some((p) => String(p).replace(/\D/g, '').length >= 10);
    });
    if (!withPhoneOrMatch.length) {
      showToast('Need a phone number to save as Known');
      setNotice('Need a phone number to save as Known');
      return;
    }
    setBusy(true);
    setNotice('');
    try {
      const n = await confirmAddKnownPeople(peopleFromContacts(withPhoneOrMatch));
      if (n > 0) {
        setSelected({});
        showToast(`Adding ${n} to Known`);
        if (router.canDismiss()) router.dismissAll();
        router.navigate('/(tabs)');
        return;
      }
      const message = 'Those contacts are already in Known or Circle';
      showToast(message);
      setNotice(message);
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
        <BackArrow onPress={() => router.back()} />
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
            data={mainList}
            keyExtractor={(item) => item.id}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
            contentContainerStyle={{ paddingBottom: insets.bottom + (selectedCount ? 108 : 40) }}
            ListHeaderComponent={
              <View>
                {addedYou.length ? (
                  <View style={styles.addedBlock}>
                    <Text style={styles.addedTitle}>Added you</Text>
                    {addedYou.map((item) => {
                      const saving = addingBackId === item.key;
                      return (
                        <View key={item.key} style={styles.addedRow}>
                          <View style={styles.avatar}>
                            <Text style={styles.avatarTxt}>
                              {(item.firstName[0] || '?').toUpperCase()}
                            </Text>
                          </View>
                          <Text style={styles.addedName} numberOfLines={1}>
                            {item.name}
                          </Text>
                          <Pressable
                            style={[styles.addBackBtn, (busy || !!addingBackId) && styles.addBackBtnOff]}
                            onPress={() => void onAddBack(item)}
                            disabled={busy || !!addingBackId}
                          >
                            <Text style={styles.addBackTxt}>{saving ? 'Adding…' : 'Add back'}</Text>
                          </Pressable>
                        </View>
                      );
                    })}
                  </View>
                ) : null}
                <Text style={styles.count}>
                  {filtered.length}
                  {onCircleCount ? ` · ${onCircleCount} on Circle` : ''}
                </Text>
              </View>
            }
            renderItem={({ item }) => {
              const match = matches[item.id];
              const held = heldFor(item);
              const onApp = Boolean(match);
              const isOn = !!selected[item.id];
              const meta =
                held === 'self'
                  ? 'You'
                  : held === 'circle'
                    ? 'Circle'
                    : held === 'known'
                      ? 'Known'
                      : onApp
                        ? 'On Circle'
                        : '';
              return (
                <Pressable
                  style={[styles.row, isOn && styles.rowOn, held && styles.rowHeld]}
                  onPress={() => toggle(item)}
                  disabled={!!held}
                >
                  <View style={[styles.check, isOn && styles.checkOn, held && styles.checkDone]}>
                    {held || isOn ? (
                      <Ionicons
                        name="checkmark"
                        size={14}
                        color={held ? Colors.textMuted : Colors.bg}
                      />
                    ) : null}
                  </View>
                  <View style={styles.avatar}>
                    <Text style={styles.avatarTxt}>
                      {(item.firstName[0] || '?').toUpperCase()}
                    </Text>
                  </View>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={[styles.name, held && styles.nameHeld]} numberOfLines={1}>
                      {item.name}
                    </Text>
                    {meta ? <Text style={styles.meta}>{meta}</Text> : null}
                  </View>
                </Pressable>
              );
            }}
            ListEmptyComponent={
              addedYou.length ? undefined : (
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
              )
            }
          />

          {selectedCount > 0 ? (
            <View style={[styles.bar, { paddingBottom: Math.max(insets.bottom, 12) }]}>
              {notice ? <Text style={styles.notice}>{notice}</Text> : null}
              <Text style={styles.barCount}>
                {`${selectedCount} selected · ${Math.max(0, room - selectedCount)} spots left`}
              </Text>
              <View style={styles.barActions}>
                <Pressable
                  style={[styles.barBtn, styles.barBtnPrimary]}
                  onPress={() => void onAddKnown()}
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
  addedBlock: { marginTop: 10, marginBottom: 4 },
  addedTitle: {
    color: Colors.text,
    fontFamily: Fonts.sansSemi,
    fontSize: 13,
    marginBottom: 4,
  },
  addedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 11,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Colors.border,
  },
  addedName: { flex: 1, minWidth: 0, color: Colors.text, fontSize: 15, fontFamily: Fonts.sansSemi },
  addBackBtn: {
    borderRadius: Radii.full,
    backgroundColor: Colors.accent,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  addBackBtnOff: { opacity: 0.55 },
  addBackTxt: { color: Colors.bg, fontFamily: Fonts.sansBold, fontSize: 13 },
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
  rowHeld: {
    opacity: 0.55,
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
  nameHeld: { color: Colors.textMuted },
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
  notice: {
    color: Colors.accent,
    fontSize: 13,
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
