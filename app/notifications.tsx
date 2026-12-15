import React, { useCallback, useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import Swipeable, {
  SwipeDirection,
  type SwipeableMethods,
} from 'react-native-gesture-handler/ReanimatedSwipeable';
import {
  AppNotification,
  getPerson,
  isActionableReceivedIntro,
  isBridgeContactNotice,
  isConfidential,
  noteOpenForNotification,
  polishNotification,
} from '@/constants/mockData';
import { Colors, Fonts, Spacing } from '@/constants/theme';
import { useApp } from '@/context/AppContext';
import { Avatar } from '@/components/ui';
import { confirmInvite } from '@/lib/connectMethods';

function firstName(full: string) {
  return (full || '').trim().split(/\s+/)[0] || full || 'Them';
}

function UpdateRow({
  n,
  onOpen,
  onClear,
  onAsk,
}: {
  n: AppNotification;
  onOpen: () => void;
  onClear: () => void;
  onAsk?: () => void;
}) {
  const swipeRef = useRef<SwipeableMethods | null>(null);
  const person = n.personId ? getPerson(n.personId) : undefined;
  const hidden = person ? isConfidential(person) : false;

  return (
    <Swipeable
      ref={swipeRef}
      overshootRight={false}
      friction={2}
      rightThreshold={56}
      onSwipeableOpen={(dir) => {
        if (dir !== SwipeDirection.RIGHT) return;
        swipeRef.current?.close();
        onClear();
      }}
      renderRightActions={() => (
        <View style={styles.swipeClear}>
          <Text style={styles.swipeClearTxt}>Clear</Text>
        </View>
      )}
    >
      <Pressable style={styles.row} onPress={onOpen}>
        <View>
          <Avatar
            initials={
              hidden
                ? '?'
                : (person?.initials || n.title.trim()[0] || '?').toUpperCase()
            }
            photo={hidden ? undefined : person?.photo}
            size={44}
          />
          {n.unread ? <View style={styles.unread} /> : null}
        </View>
        <View style={styles.mid}>
          <Text style={styles.rowTitle} numberOfLines={1}>
            {hidden ? person?.profession : n.title}
          </Text>
          <Text style={styles.rowBody} numberOfLines={2}>
            {hidden
              ? `Confidential${person?.location ? ` · ${person.location}` : ''}`
              : n.body}
          </Text>
        </View>
        {n.time ? <Text style={styles.time}>{n.time}</Text> : null}
        {person && hidden && onAsk ? (
          <Pressable onPress={onAsk} hitSlop={8}>
            <Text style={styles.cta}>Ask</Text>
          </Pressable>
        ) : null}
      </Pressable>
    </Swipeable>
  );
}

export default function NotificationsScreen() {
  const router = useRouter();
  const {
    notifications,
    markNotificationsRead,
    clearNotifications,
    clearNotification,
    requestIntro,
    profile,
    intros,
    refreshNotifications,
    refreshIntros,
    refreshNetwork,
    showToast,
  } = useApp();
  const [confirmBusy, setConfirmBusy] = useState<string | null>(null);

  useFocusEffect(
    useCallback(() => {
      let cancelled = false;
      void (async () => {
        // Load first, then mark read on the server so the next refresh
        // doesn’t revive old unread badges.
        await refreshNotifications();
        await refreshIntros();
        if (cancelled) return;
        await markNotificationsRead();
      })();
      return () => {
        cancelled = true;
      };
    }, [markNotificationsRead, refreshIntros, refreshNotifications])
  );

  const needsAction = intros.filter(isActionableReceivedIntro);
  const inviteConfirms = useMemo(
    () => notifications.filter((n) => n.action === 'invite_confirm' && n.askId),
    [notifications]
  );
  const items = useMemo(
    () =>
      notifications
        .filter((n) => !isBridgeContactNotice(n, intros) && n.action !== 'invite_confirm')
        .map((n) => polishNotification(n, intros)),
    [notifications, intros]
  );

  const acceptInvite = async (n: AppNotification) => {
    if (!n.askId || confirmBusy) return;
    setConfirmBusy(n.askId);
    try {
      const res = await confirmInvite(n.askId);
      if (!res.ok) {
        showToast(res.error);
        return;
      }
      clearNotification(n.id);
      void refreshNetwork();
      void refreshNotifications();
      showToast(
        res.peer?.name ? `${res.peer.name} is in your Circle` : 'You’re connected'
      );
      router.push({
        pathname: '/connect-success',
        params: {
          name: res.peer?.name || 'Peer',
          method: 'Invite confirm',
          ...(res.peer?.id ? { personId: res.peer.id } : {}),
        },
      });
    } finally {
      setConfirmBusy(null);
    }
  };

  const openItem = (n: AppNotification) => {
    if (n.action === 'invite_confirm') {
      void acceptInvite(n);
      return;
    }
    const note = noteOpenForNotification(n, intros);
    if (note && 'threadId' in note) {
      router.push(`/pulse/${note.threadId}`);
      return;
    }
    if (note && 'peerId' in note) {
      router.push({
        pathname: '/pulse/[id]',
        params: { id: 'new', peerId: note.peerId, introId: note.introId || '' },
      });
      return;
    }
    if (n.action === 'intro') {
      router.push('/(tabs)/introductions');
      return;
    }
    if (n.action === 'connect') {
      if (n.personId) {
        router.push(`/person/${n.personId}`);
        return;
      }
      router.push('/connect');
      return;
    }
    const person = n.personId ? getPerson(n.personId) : undefined;
    if (person) router.push(`/person/${person.id}`);
    else if (n.personId) router.push(`/person/${n.personId}`);
  };

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      {needsAction.length > 0 || inviteConfirms.length > 0 ? (
        <View style={styles.block}>
          <Text style={styles.sectionLabel}>Needs you</Text>
          {inviteConfirms.map((n) => (
            <Pressable
              key={`inv-${n.id}`}
              style={styles.row}
              onPress={() => void acceptInvite(n)}
              disabled={confirmBusy === n.askId}
            >
              <Avatar
                initials={(getPerson(n.personId || '')?.initials || n.title[0] || '?').toUpperCase()}
                photo={getPerson(n.personId || '')?.photo}
                size={44}
              />
              <View style={styles.mid}>
                <Text style={styles.rowTitle} numberOfLines={1}>
                  {n.title}
                </Text>
                <Text style={styles.rowBody} numberOfLines={2}>
                  {n.body}
                </Text>
              </View>
              <Text style={styles.cta}>
                {confirmBusy === n.askId ? '…' : 'Confirm'}
              </Text>
            </Pressable>
          ))}
          {needsAction.map((item) => (
            <Pressable
              key={`act-${item.id}`}
              style={styles.row}
              onPress={() => router.push('/(tabs)/introductions')}
            >
              <Avatar
                initials={(firstName(item.fromName)[0] || '?').toUpperCase()}
                photo={getPerson(item.fromId || '')?.photo}
                size={44}
              />
              <View style={styles.mid}>
                <Text style={styles.rowTitle} numberOfLines={1}>
                  {firstName(item.fromName)} → {firstName(item.toName)}
                </Text>
                <Text style={styles.rowBody} numberOfLines={1}>
                  {item.status === 'awaiting_target' ? 'Open Pulse with them' : 'Approve this intro'}
                </Text>
              </View>
              <Text style={styles.cta}>
                {item.status === 'awaiting_target' ? 'Open' : 'Approve'}
              </Text>
            </Pressable>
          ))}
        </View>
      ) : null}

      {items.length === 0 && needsAction.length === 0 ? (
        <Text style={styles.empty}>You’re all caught up.</Text>
      ) : items.length > 0 ? (
        <View style={styles.block}>
          <View style={styles.clearRow}>
            <Text style={styles.sectionLabel}>Updates</Text>
            <Pressable onPress={() => void clearNotifications()} hitSlop={10}>
              <Text style={styles.clear}>Clear</Text>
            </Pressable>
          </View>
          {items.map((n) => {
            const person = n.personId ? getPerson(n.personId) : undefined;
            const hidden = person ? isConfidential(person) : false;
            return (
              <UpdateRow
                key={n.id}
                n={n}
                onOpen={() => openItem(n)}
                onClear={() => void clearNotification(n.id)}
                onAsk={
                  person && hidden
                    ? () => {
                        requestIntro(
                          person.id,
                          `${profile.name.split(' ')[0]} would like an introduction to a ${person.profession}${
                            person.location ? ` in ${person.location}` : ''
                          }.`
                        );
                        router.push('/introductions');
                      }
                    : undefined
                }
              />
            );
          })}
        </View>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.bg },
  content: { paddingHorizontal: Spacing.lg, paddingTop: 8, paddingBottom: 48 },
  block: { gap: 2 },
  sectionLabel: {
    color: Colors.textMuted,
    fontSize: 11,
    fontFamily: Fonts.sansSemi,
    letterSpacing: 1.1,
    textTransform: 'uppercase',
    marginTop: 8,
    marginBottom: 10,
  },
  clearRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  clear: {
    color: Colors.accent,
    fontSize: 14,
    fontFamily: Fonts.sansSemi,
    marginTop: 8,
    marginBottom: 10,
  },
  empty: {
    color: Colors.textMuted,
    textAlign: 'center',
    marginTop: 64,
    fontSize: 15,
    fontFamily: Fonts.sans,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Colors.border,
    backgroundColor: Colors.bg,
  },
  mid: { flex: 1, minWidth: 0 },
  rowTitle: {
    color: Colors.text,
    fontSize: 15,
    fontFamily: Fonts.sansSemi,
    letterSpacing: -0.2,
  },
  rowBody: {
    color: Colors.textSecondary,
    fontSize: 13,
    lineHeight: 18,
    marginTop: 3,
    fontFamily: Fonts.sans,
  },
  time: {
    color: Colors.textMuted,
    fontSize: 11,
    fontFamily: Fonts.sans,
    marginLeft: 4,
  },
  cta: {
    color: Colors.accent,
    fontSize: 13,
    fontFamily: Fonts.sansSemi,
  },
  unread: {
    position: 'absolute',
    top: 0,
    right: 0,
    width: 9,
    height: 9,
    borderRadius: 5,
    backgroundColor: '#E24B4A',
    borderWidth: 2,
    borderColor: Colors.bg,
  },
  swipeClear: {
    width: 88,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(217,137,137,0.18)',
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Colors.border,
  },
  swipeClearTxt: {
    color: Colors.danger,
    fontFamily: Fonts.sansSemi,
    fontSize: 13,
  },
});
