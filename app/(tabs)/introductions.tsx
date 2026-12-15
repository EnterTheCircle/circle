import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Avatar, PrimaryButton } from '@/components/ui';
import { IntroNoteSheet } from '@/components/IntroNoteSheet';
import { ShareContactConfirm } from '@/components/ShareContactConfirm';
import {
  getPerson,
  isActionableReceivedIntro,
  type IntroRequest,
} from '@/constants/mockData';
import { Colors, Fonts, Radii, Spacing } from '@/constants/theme';
import { useApp } from '@/context/AppContext';
import type { NoteThreadDto } from '@/lib/api';
import { hasRealPhoto } from '@/lib/avatars';
import IntroductionsWeb from '@/components/web/IntroductionsPage';
import { useIsNarrowWeb } from '@/lib/useWebLayout';
import { hapticLight, hapticMedium, hapticSuccess, hapticWarning } from '@/lib/feedback';
import { hasClosedMessageLink } from '@/lib/introGate';
import { introNoteLines, quoteIntroNote } from '@/lib/introNote';
import { PremiumBackdrop } from '@/components/PremiumBackdrop';

export default function IntroductionsScreen() {
  const narrowWeb = useIsNarrowWeb();
  if (Platform.OS === 'web' && !narrowWeb) return <IntroductionsWeb />;
  return <IntroductionsNative />;
}

function firstName(full: string) {
  return (full || '').trim().split(/\s+/)[0] || full || 'Them';
}

type StatusTone = 'pending' | 'approved' | 'connected' | 'rejected';

function statusTone(item: IntroRequest): StatusTone {
  if (item.status === 'declined') return 'rejected';
  if (item.status === 'channel_open' || item.status === 'accepted') return 'connected';
  if (item.status === 'awaiting_target') return 'approved';
  return 'pending';
}

/** Short, plain status pills. */
function statusLabel(tone: StatusTone): string {
  switch (tone) {
    case 'rejected':
      return 'Rejected';
    case 'connected':
      return 'Connected';
    case 'approved':
      return 'Approved';
    default:
      return 'Pending';
  }
}

function statusColor(tone: StatusTone): string {
  if (tone === 'connected') return Colors.success;
  if (tone === 'rejected') return Colors.danger;
  if (tone === 'approved') return Colors.cyan || Colors.accent;
  return Colors.accent;
}

/** Clear title — what this intro is about for you. */
function cardTitle(item: IntroRequest, tab: 'received' | 'sent'): string {
  const bridge = firstName(item.bridgeName || item.mutual || 'them');
  const target = firstName(item.toName);
  const from = firstName(item.fromName);
  if (tab === 'sent') return `${from} → ${target}`;
  if (item.viewerRole === 'target') return from;
  if (item.viewerRole === 'bridge') return `${from} → ${target}`;
  return `${from} → ${target}`;
}

/** Plain-language status of what happened / what’s next. */
function subtitle(item: IntroRequest, tab: 'received' | 'sent', tone: StatusTone): string {
  const bridge = firstName(item.bridgeName || item.mutual || 'them');
  const target = firstName(item.toName);
  const from = firstName(item.fromName);

  if (tab === 'sent') {
    if (tone === 'pending') return `You asked ${bridge} to introduce you to ${target}`;
    if (tone === 'approved') return `${bridge} approved · waiting on ${target} to open Pulse`;
    if (tone === 'connected') return `${bridge} introduced you to ${target}`;
    if (tone === 'rejected') return `${bridge} declined the intro to ${target}`;
    return '';
  }
  if (item.viewerRole === 'target') {
    if (tone === 'approved') return `${from} wants to meet you · via ${bridge}`;
    if (tone === 'connected') return `Pulse open with ${from}`;
    if (tone === 'rejected') return `You declined ${from}`;
    return `${from} via ${bridge}`;
  }
  // bridge
  if (tone === 'pending') return `${from} asked you to introduce them to ${target}`;
  if (tone === 'approved') return `You approved · waiting on ${target} to open Pulse`;
  if (tone === 'connected') return `You linked ${from} and ${target}`;
  if (tone === 'rejected') return `You declined ${from} → ${target}`;
  return `${from} → ${target}`;
}

/** Profile should open the other person — never yourself as the intro target. */
function profilePersonId(item: IntroRequest): string | undefined {
  if (item.viewerRole === 'target') return item.fromId;
  if (item.viewerRole === 'bridge') return item.toId || item.fromId;
  return item.toId || item.fromId;
}

function sortRank(tone: StatusTone): number {
  // Active work first, then history.
  if (tone === 'pending') return 0;
  if (tone === 'approved') return 1;
  if (tone === 'connected') return 2;
  return 3;
}

/** Collapse duplicate asks (same people + status). */
function dedupeIntros(list: IntroRequest[]): IntroRequest[] {
  const seen = new Set<string>();
  const out: IntroRequest[] = [];
  for (const item of list) {
    const key = [
      item.type,
      item.kind,
      item.fromId || item.fromName,
      item.toId || item.toName,
      item.bridgeId || item.bridgeName || item.mutual,
      item.status,
    ].join('|');
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(item);
  }
  return out;
}

function IntroductionsNative() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const {
    intros,
    respondIntro,
    refreshIntros,
    notes,
    refreshNotes,
    networkFirst,
    profile,
  } = useApp();
  const [tab, setTab] = useState<'received' | 'sent' | 'pulse'>('received');
  const [shareIntro, setShareIntro] = useState<IntroRequest | null>(null);
  const [shareBusy, setShareBusy] = useState(false);
  const [noteIntro, setNoteIntro] = useState<IntroRequest | null>(null);
  const [noteBusy, setNoteBusy] = useState(false);

  useFocusEffect(
    useCallback(() => {
      void refreshIntros();
      void refreshNotes();
    }, [refreshIntros, refreshNotes])
  );

  useEffect(() => {
    void refreshIntros();
    void refreshNotes();
  }, [refreshIntros, refreshNotes]);

  const notePhoto = (n: NoteThreadDto) => {
    const live = getPerson(n.peer.id);
    if (hasRealPhoto(live?.photo)) return live!.photo;
    return hasRealPhoto(n.peer.photo) ? n.peer.photo : '';
  };

  const list = useMemo(() => {
    if (tab === 'pulse') return [];
    const filtered = dedupeIntros(intros.filter((i) => i.type === tab));
    return filtered.sort((a, b) => {
      const ra = sortRank(statusTone(a));
      const rb = sortRank(statusTone(b));
      if (ra !== rb) return ra - rb;
      return (b.createdAt || 0) - (a.createdAt || 0);
    });
  }, [intros, tab]);

  const messageable = useMemo(() => {
    const byId = new Map<
      string,
      { id: string; firstName: string; name: string; photo?: string; threadId?: string }
    >();
    for (const p of networkFirst) {
      if (!p.id || p.layer === 'known') continue;
      byId.set(p.id, {
        id: p.id,
        firstName: p.firstName || firstName(p.name),
        name: p.name,
        photo: p.photo,
      });
    }
    for (const i of intros) {
      if (i.status !== 'accepted' && i.status !== 'channel_open') continue;
      const peerId = i.viewerRole === 'target' ? i.fromId : i.toId;
      const peerName = i.viewerRole === 'target' ? i.fromName : i.toName;
      if (!peerId) continue;
      if (!byId.has(peerId)) {
        const live = getPerson(peerId);
        byId.set(peerId, {
          id: peerId,
          firstName: live?.firstName || firstName(peerName),
          name: live?.name || peerName,
          photo: live?.photo,
        });
      }
    }
    for (const n of notes) {
      const id = n.peer?.id;
      if (!id) continue;
      const prev = byId.get(id);
      byId.set(id, {
        id,
        firstName: n.peer.firstName || prev?.firstName || firstName(n.peer.name),
        name: n.peer.name || prev?.name || n.peer.firstName,
        photo: notePhoto(n) || prev?.photo,
        threadId: n.id,
      });
    }
    return Array.from(byId.values()).sort((a, b) => {
      const ta = notes.find((n) => n.peer.id === a.id);
      const tb = notes.find((n) => n.peer.id === b.id);
      const ua = ta?.unread ? 0 : 1;
      const ub = tb?.unread ? 0 : 1;
      if (ua !== ub) return ua - ub;
      return a.firstName.localeCompare(b.firstName);
    });
  }, [networkFirst, intros, notes]);

  const noteLine = (n: NoteThreadDto) => {
    if (n.status === 'closed') return 'Chat closed';
    if (n.status === 'expired') return 'Ended · 5 days inactive';
    if (n.relationshipEnded) return 'Pulse isn’t available anymore';
    if (n.waitingOnThem) return 'Waiting for their reply';
    if (n.preview) return n.preview;
    if (n.openTo) return `Open to ${n.openTo}`;
    return 'Say hello — stay on topic.';
  };

  const onRespond = async (
    id: string,
    action: 'accept' | 'decline',
    opts?: { note?: string }
  ) => {
    if (action === 'accept') hapticMedium();
    else hapticWarning();
    const ok = await respondIntro(id, action, opts);
    if (ok && action === 'accept') hapticSuccess();
    return ok;
  };

  const onTapShareOrApprove = (item: IntroRequest) => {
    hapticLight();
    if (item.status === 'awaiting_target') {
      setShareIntro(item);
      return;
    }
    void onRespond(item.id, 'accept');
  };

  const confirmShare = async (note?: string) => {
    if (!shareIntro) return;
    const peerId = shareIntro.fromId;
    const introId = shareIntro.id;
    setShareBusy(true);
    try {
      const ok = await respondIntro(introId, 'accept', { note });
      if (!ok) return;
      setShareIntro(null);
      if (peerId) {
        router.push({
          pathname: '/pulse/[id]',
          params: { id: 'new', peerId, introId },
        });
      }
    } finally {
      setShareBusy(false);
    }
  };

  const confirmApproveNote = async (note: string) => {
    if (!noteIntro) return;
    setNoteBusy(true);
    try {
      const ok = await onRespond(noteIntro.id, 'accept', { note });
      if (ok) setNoteIntro(null);
    } finally {
      setNoteBusy(false);
    }
  };

  return (
    <View style={[styles.screen, { paddingTop: insets.top + 8 }]}>
      <PremiumBackdrop />
      <ShareContactConfirm
        visible={!!shareIntro}
        personName={shareIntro?.fromName || 'Them'}
        bridgeName={shareIntro?.bridgeName || shareIntro?.mutual}
        openTo={profile.openTo}
        busy={shareBusy}
        onBack={() => {
          if (shareBusy) return;
          setShareIntro(null);
        }}
        onConfirm={(note) => void confirmShare(note)}
      />
      <IntroNoteSheet
        visible={!!noteIntro}
        title={`Approve ${firstName(noteIntro?.fromName || 'them')} → ${firstName(noteIntro?.toName || 'them')}`}
        body="One short note goes to both people with your approval — or approve without one."
        placeholder="e.g. Great fit — happy to connect you"
        confirmLabel="Approve with note"
        skipLabel="Approve without a note"
        busy={noteBusy}
        onClose={() => {
          if (noteBusy) return;
          setNoteIntro(null);
        }}
        onConfirm={(note) => void confirmApproveNote(note)}
        onSkip={() => {
          void (async () => {
            if (!noteIntro) return;
            setNoteBusy(true);
            try {
              const ok = await onRespond(noteIntro.id, 'accept');
              if (ok) setNoteIntro(null);
            } finally {
              setNoteBusy(false);
            }
          })();
        }}
      />
      <Text style={styles.title}>Intros</Text>

      <View style={styles.tabs}>
        {(['received', 'sent', 'pulse'] as const).map((t) => (
          <Pressable
            key={t}
            onPress={() => {
              hapticLight();
              setTab(t);
            }}
            style={[styles.tab, tab === t && styles.tabActive]}
          >
            <Text style={[styles.tabText, tab === t && styles.tabTextActive]} numberOfLines={1}>
              {t === 'received' ? 'Received' : t === 'sent' ? 'Sent' : 'Pulse'}
            </Text>
          </Pressable>
        ))}
      </View>

      <ScrollView contentContainerStyle={{ paddingBottom: 120 }} showsVerticalScrollIndicator={false}>
        {tab === 'pulse'
          ? messageable.map((p) => {
              const thread = notes.find((n) => n.peer.id === p.id);
              return (
                <Pressable
                  key={p.id}
                  onPress={() => {
                    hapticLight();
                    const live =
                      thread &&
                      thread.status !== 'closed' &&
                      thread.status !== 'expired';
                    // Closed/expired must go through openThread (id=new), not getThread.
                    if (live && thread?.id) router.push(`/pulse/${thread.id}`);
                    else
                      router.push({
                        pathname: '/pulse/[id]',
                        params: { id: 'new', peerId: p.id },
                      });
                  }}
                  style={styles.card}
                >
                  <View style={styles.row}>
                    <Avatar
                      initials={(p.firstName[0] || '?').toUpperCase()}
                      photo={hasRealPhoto(p.photo) ? p.photo : thread ? notePhoto(thread) : ''}
                      size={44}
                    />
                    <View style={styles.mid}>
                      <Text style={styles.cardTitle} numberOfLines={1}>
                        {p.firstName || p.name}
                      </Text>
                      <Text
                        style={[styles.meta, thread?.waitingOnThem && { color: Colors.accent }]}
                        numberOfLines={2}
                      >
                        {thread ? noteLine(thread) : 'Pulse'}
                      </Text>
                    </View>
                    {thread?.unread ? <View style={styles.noteUnread} /> : null}
                  </View>
                </Pressable>
              );
            })
          : list.map((item) => {
          const canAct = tab === 'received' && isActionableReceivedIntro(item);
          const tone = statusTone(item);
          const pill = statusLabel(tone);
          const color = statusColor(tone);
          const title = cardTitle(item, tab);
          const line = subtitle(item, tab, tone);
          const dim = tone === 'rejected' || (tone === 'connected' && !canAct);
          const profileId = profilePersonId(item);
          const avatarPerson =
            (profileId ? getPerson(profileId) : undefined) ||
            getPerson(item.toId) ||
            getPerson(item.fromId || '');

          return (
            <View key={item.id} style={[styles.card, dim && styles.cardDim]}>
              <View style={styles.row}>
                {avatarPerson ? (
                  <Avatar
                    initials={avatarPerson.initials}
                    color={avatarPerson.color}
                    photo={avatarPerson.photo}
                    size={44}
                  />
                ) : (
                  <View style={styles.avatarFallback}>
                    <Text style={styles.avatarFallbackTxt}>
                      {(
                        (item.viewerRole === 'target'
                          ? firstName(item.fromName)
                          : firstName(item.toName))[0] || '?'
                      ).toUpperCase()}
                    </Text>
                  </View>
                )}
                <View style={styles.mid}>
                  <Text style={styles.cardTitle} numberOfLines={1}>
                    {title}
                  </Text>
                  {line ? (
                    <Text style={styles.meta} numberOfLines={1}>
                      {line}
                    </Text>
                  ) : null}
                </View>
                <View style={[styles.pill, { borderColor: color + '55' }]}>
                  <Text style={[styles.pillTxt, { color }]}>{pill}</Text>
                </View>
              </View>

              {introNoteLines(item, tab).map((n) => (
                <Text key={`${item.id}-${n.label}-${n.text}`} style={styles.noteQuote} numberOfLines={2}>
                  <Text style={styles.noteLabel}>{n.label} · </Text>
                  {quoteIntroNote(n.text)}
                </Text>
              ))}

              {canAct ? (
                <View style={styles.actionsCol}>
                  <PrimaryButton
                    title={item.status === 'awaiting_target' ? 'Open Pulse' : 'Approve'}
                    onPress={() => onTapShareOrApprove(item)}
                  />
                  {item.status !== 'awaiting_target' ? (
                    <Pressable
                      onPress={() => {
                        hapticLight();
                        setNoteIntro(item);
                      }}
                      hitSlop={8}
                      style={styles.noteAction}
                    >
                      <Text style={styles.noteActionTxt}>Approve with a note</Text>
                    </Pressable>
                  ) : null}
                  <Pressable
                    onPress={() => void onRespond(item.id, 'decline')}
                    hitSlop={10}
                    style={styles.dismiss}
                  >
                    <Text style={styles.dismissTxt}>Dismiss</Text>
                  </Pressable>
                </View>
              ) : (
                <View style={styles.actions}>
                  {['approved', 'connected'].includes(tone) &&
                  item.viewerRole !== 'bridge' &&
                  !hasClosedMessageLink(
                    item.viewerRole === 'target' ? item.fromId : item.toId,
                    notes
                  ) ? (
                    <PrimaryButton
                      title="Message"
                      onPress={() => {
                        hapticLight();
                        const peerId =
                          item.viewerRole === 'target' ? item.fromId : item.toId;
                        if (!peerId) return;
                        router.push({
                          pathname: '/pulse/[id]',
                          params: { id: 'new', peerId, introId: item.id },
                        });
                      }}
                      style={{ flex: 1 }}
                    />
                  ) : null}
                  <PrimaryButton
                    title="Profile"
                    variant="ghost"
                    onPress={() => {
                      hapticLight();
                      if (!profileId) return;
                      router.push(`/person/${profileId}`);
                    }}
                    style={{ flex: 1 }}
                  />
                </View>
              )}
            </View>
          );
        })}

        {tab === 'pulse' && messageable.length === 0 ? (
          <Text style={styles.empty}>People you can Pulse show up here.</Text>
        ) : null}
        {tab !== 'pulse' && list.length === 0 ? (
          <Text style={styles.empty}>
            {tab === 'received' ? 'Nothing waiting.' : 'Nothing sent yet.'}
          </Text>
        ) : null}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.bg, paddingHorizontal: Spacing.lg },
  title: {
    color: Colors.text,
    fontSize: 28,
    fontFamily: Fonts.serifBold,
    marginBottom: 14,
  },
  tabs: {
    flexDirection: 'row',
    backgroundColor: 'rgba(22,20,18,0.9)',
    borderRadius: Radii.full,
    borderWidth: 1,
    borderColor: Colors.borderStrong,
    padding: 3,
    marginBottom: 16,
  },
  tab: { flex: 1, paddingVertical: 9, borderRadius: Radii.full, alignItems: 'center', minWidth: 0 },
  tabActive: { backgroundColor: Colors.accent },
  tabText: { color: Colors.textMuted, fontWeight: '700', fontSize: 12 },
  tabTextActive: { color: Colors.bg },
  card: {
    borderRadius: Radii.xl,
    borderWidth: 1,
    borderColor: Colors.borderStrong,
    padding: 14,
    marginBottom: 10,
    backgroundColor: 'rgba(22,20,18,0.92)',
  },
  cardDim: { opacity: 0.72 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  mid: { flex: 1, minWidth: 0 },
  cardTitle: {
    color: Colors.text,
    fontSize: 16,
    fontFamily: Fonts.sansSemi,
    letterSpacing: -0.2,
  },
  meta: { color: Colors.textMuted, marginTop: 3, fontSize: 12 },
  pill: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: 1,
    backgroundColor: 'rgba(0,0,0,0.2)',
  },
  pillTxt: { fontSize: 10, fontWeight: '800', letterSpacing: 0.2 },
  avatarFallback: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: Colors.accentSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarFallbackTxt: { color: Colors.accent, fontWeight: '800' },
  actions: { flexDirection: 'row', gap: 8, marginTop: 12 },
  actionsCol: { marginTop: 12, gap: 6 },
  noteQuote: {
    color: Colors.textSecondary,
    fontSize: 13,
    lineHeight: 18,
    marginTop: 10,
    fontFamily: Fonts.sans,
  },
  noteLabel: {
    color: Colors.textMuted,
    fontFamily: Fonts.sansSemi,
    fontSize: 11,
  },
  noteAction: { alignItems: 'center', paddingVertical: 4 },
  noteActionTxt: { color: Colors.accent, fontSize: 13, fontFamily: Fonts.sansSemi },
  dismiss: { alignItems: 'center', paddingVertical: 6 },
  dismissTxt: { color: Colors.textMuted, fontSize: 13, fontWeight: '600' },
  empty: {
    color: Colors.textMuted,
    textAlign: 'center',
    marginTop: 56,
    fontFamily: Fonts.sans,
  },
  noteUnread: {
    width: 9,
    height: 9,
    borderRadius: 5,
    backgroundColor: Colors.accent,
    marginTop: 4,
  },
});
