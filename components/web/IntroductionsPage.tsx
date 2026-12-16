import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Avatar, PrimaryButton } from '@/components/ui';
import { IntroNoteSheet } from '@/components/IntroNoteSheet';
import { ShareContactConfirm } from '@/components/ShareContactConfirm';
import {
  IntroRequest,
  getPerson,
  isActionableReceivedIntro,
} from '@/constants/mockData';
import { Colors, Fonts, Radii } from '@/constants/theme';
import { useApp } from '@/context/AppContext';
import type { NoteThreadDto } from '@/lib/api';
import { hasRealPhoto } from '@/lib/avatars';
import { useIsNarrowWeb } from '@/lib/useWebLayout';
import { hasClosedMessageLink } from '@/lib/introGate';
import { introNoteLines, quoteIntroNote } from '@/lib/introNote';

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

function statusLabel(tone: StatusTone): string {
  switch (tone) {
    case 'rejected':
      return 'Dismissed';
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

function introIdentityOpen(item: IntroRequest) {
  return item.status === 'accepted' || item.status === 'channel_open';
}

function sentTargetName(item: IntroRequest) {
  if (item.targetConfidential && !introIdentityOpen(item) && item.viewerRole !== 'bridge') {
    return 'Confidential';
  }
  return item.toName;
}

function cardTitle(item: IntroRequest, tab: 'received' | 'sent'): string {
  const target = firstName(sentTargetName(item));
  const from = firstName(item.fromName);
  if (tab === 'sent') return `${from} → ${target}`;
  if (item.viewerRole === 'target') return from;
  return `${from} → ${target}`;
}

function subtitle(item: IntroRequest, tab: 'received' | 'sent', tone: StatusTone): string {
  const bridge = firstName(item.bridgeName || item.mutual || 'them');
  const target = firstName(sentTargetName(item));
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
  if (tone === 'pending') return `${from} asked you to introduce them to ${target}`;
  if (tone === 'approved') return `You approved · waiting on ${target} to open Pulse`;
  if (tone === 'connected') return `You linked ${from} and ${target}`;
  if (tone === 'rejected') return `You declined ${from} → ${target}`;
  return `${from} → ${target}`;
}

function profilePersonId(item: IntroRequest): string | undefined {
  if (item.viewerRole === 'target') return item.fromId;
  if (item.viewerRole === 'bridge') return item.toId || item.fromId;
  return item.toId || item.fromId;
}

function sortRank(tone: StatusTone): number {
  if (tone === 'pending') return 0;
  if (tone === 'approved') return 1;
  if (tone === 'connected') return 2;
  return 3;
}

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

export default function IntroductionsWeb() {
  const narrow = useIsNarrowWeb();
  const router = useRouter();
  const { intros, respondIntro, profile, refreshIntros, notes, refreshNotes } = useApp();
  const [tab, setTab] = useState<'received' | 'sent' | 'pulse'>('received');
  const [shareIntro, setShareIntro] = useState<IntroRequest | null>(null);
  const [shareBusy, setShareBusy] = useState(false);
  const [noteIntro, setNoteIntro] = useState<IntroRequest | null>(null);
  const [noteBusy, setNoteBusy] = useState(false);

  useEffect(() => {
    void refreshIntros();
    void refreshNotes();
  }, [refreshIntros, refreshNotes]);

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

  const noteThreads = useMemo(() => {
    return [...notes]
      .filter((n) => n.status === 'open' || n.preview)
      .sort((a, b) => {
        const ua = a.unread ? 0 : 1;
        const ub = b.unread ? 0 : 1;
        if (ua !== ub) return ua - ub;
        const la = a.messages[a.messages.length - 1]?.createdAt || a.expiresAt;
        const lb = b.messages[b.messages.length - 1]?.createdAt || b.expiresAt;
        return lb - la;
      });
  }, [notes]);

  const notePhoto = (n: NoteThreadDto) => {
    const live = getPerson(n.peer.id);
    if (hasRealPhoto(live?.photo)) return live!.photo;
    return hasRealPhoto(n.peer.photo) ? n.peer.photo : '';
  };

  const noteLine = (n: NoteThreadDto) => {
    if (n.status === 'closed') return 'Chat closed';
    if (n.status === 'expired') return 'Ended · 5 days inactive';
    if (n.relationshipEnded) return 'Pulse isn’t available anymore';
    if (n.waitingOnThem) return 'Waiting for their reply';
    if (n.preview) return n.preview;
    if (n.openTo) return `Open to ${n.openTo}`;
    return 'Say hello — stay on topic.';
  };

  const onTapShareOrApprove = (item: IntroRequest) => {
    if (item.status === 'awaiting_target') {
      setShareIntro(item);
      return;
    }
    void respondIntro(item.id, 'accept');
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
      const ok = await respondIntro(noteIntro.id, 'accept', { note });
      if (ok) setNoteIntro(null);
    } finally {
      setNoteBusy(false);
    }
  };

  return (
    <View style={[styles.page, narrow && styles.pageNarrow]}>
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
              const ok = await respondIntro(noteIntro.id, 'accept');
              if (ok) setNoteIntro(null);
            } finally {
              setNoteBusy(false);
            }
          })();
        }}
      />
      <Text style={[styles.title, narrow && styles.titleNarrow]}>Intros</Text>

      <View style={styles.tabs}>
        {(['received', 'sent', 'pulse'] as const).map((t) => (
          <Pressable key={t} onPress={() => setTab(t)} style={[styles.tab, tab === t && styles.tabActive]}>
            <Text style={[styles.tabText, tab === t && styles.tabTextActive]} numberOfLines={1}>
              {t === 'received' ? 'Received' : t === 'sent' ? 'Sent' : 'Pulse'}
            </Text>
          </Pressable>
        ))}
      </View>

      <ScrollView contentContainerStyle={styles.grid}>
        {tab === 'pulse'
          ? noteThreads.map((n) => (
              <Pressable
                key={n.id}
                onPress={() => {
                  const live = n.status !== 'closed' && n.status !== 'expired';
                  if (live) router.push(`/pulse/${n.id}`);
                  else
                    router.push({
                      pathname: '/pulse/[id]',
                      params: { id: 'new', peerId: n.peer.id },
                    });
                }}
                style={styles.card}
              >
                <View style={styles.cardTop}>
                  <Avatar
                    initials={(n.peer.firstName[0] || '?').toUpperCase()}
                    photo={notePhoto(n)}
                    size={44}
                  />
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={styles.cardTitle} numberOfLines={1}>
                      {n.peer.firstName || n.peer.name}
                    </Text>
                    <Text style={styles.meta} numberOfLines={2}>
                      {noteLine(n)}
                    </Text>
                  </View>
                  {n.unread ? <View style={styles.noteUnread} /> : null}
                </View>
              </Pressable>
            ))
          : list.map((item) => {
          const person = getPerson(item.toId) || getPerson(item.fromId || '');
          const canAct = tab === 'received' && isActionableReceivedIntro(item);
          const tone = statusTone(item);
          const color = statusColor(tone);
          const line = subtitle(item, tab, tone);
          const dim = tone === 'rejected' || (tone === 'connected' && !canAct);

          return (
            <View key={item.id} style={[styles.card, dim && styles.cardDim]}>
              <View style={styles.cardTop}>
                {person ? (
                  <Avatar
                    initials={
                      item.targetConfidential && !introIdentityOpen(item) && item.viewerRole !== 'bridge'
                        ? '?'
                        : person.initials
                    }
                    photo={
                      item.targetConfidential && !introIdentityOpen(item) && item.viewerRole !== 'bridge'
                        ? undefined
                        : person.photo
                    }
                    color={
                      item.targetConfidential && !introIdentityOpen(item) && item.viewerRole !== 'bridge'
                        ? '#64748B'
                        : person.color
                    }
                    size={44}
                  />
                ) : (
                  <View style={styles.avatarFallback}>
                    <Text style={styles.avatarFallbackTxt}>
                      {(firstName(item.toName)[0] || '?').toUpperCase()}
                    </Text>
                  </View>
                )}
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={styles.cardTitle} numberOfLines={1}>
                    {cardTitle(item, tab)}
                  </Text>
                  {line ? (
                    <Text style={styles.meta} numberOfLines={1}>
                      {line}
                    </Text>
                  ) : null}
                </View>
                <View style={[styles.status, { borderColor: color + '55' }]}>
                  <Text style={[styles.statusText, { color }]}>{statusLabel(tone)}</Text>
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
                      onPress={() => setNoteIntro(item)}
                      hitSlop={8}
                      style={styles.noteAction}
                    >
                      <Text style={styles.noteActionTxt}>Approve with a note</Text>
                    </Pressable>
                  ) : null}
                  <Pressable
                    onPress={() => void respondIntro(item.id, 'decline')}
                    hitSlop={8}
                    style={styles.quietDismiss}
                  >
                    <Text style={styles.quietDismissTxt}>Dismiss</Text>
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
                        const peerId = item.viewerRole === 'target' ? item.fromId : item.toId;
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
                      const pid = profilePersonId(item);
                      if (!pid) return;
                      router.push(`/person/${pid}`);
                    }}
                    style={{ flex: 1 }}
                  />
                </View>
              )}
            </View>
          );
        })}
        {tab === 'pulse' && noteThreads.length === 0 ? (
          <Text style={styles.empty}>No Pulse yet. Open someone in Circle and tap Pulse.</Text>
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
  page: { flex: 1, padding: 28, maxWidth: 720 },
  pageNarrow: { padding: 16, maxWidth: '100%' as unknown as number },
  title: {
    color: Colors.text,
    fontSize: 32,
    fontFamily: Fonts.serifBold,
    marginBottom: 16,
  },
  titleNarrow: { fontSize: 28 },
  tabs: {
    flexDirection: 'row',
    backgroundColor: Colors.bgElevated,
    borderRadius: Radii.full,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: 3,
    marginBottom: 16,
    maxWidth: 360,
  },
  tab: { flex: 1, paddingVertical: 10, borderRadius: Radii.full, alignItems: 'center' },
  tabActive: { backgroundColor: Colors.accentSoft },
  tabText: { color: Colors.textMuted, fontWeight: '700', fontSize: 13 },
  tabTextActive: { color: Colors.accent },
  grid: { gap: 10, paddingBottom: 40 },
  card: {
    borderRadius: Radii.xl,
    borderWidth: 1,
    borderColor: Colors.borderStrong,
    padding: 14,
    backgroundColor: Colors.bgCard,
  },
  cardDim: { opacity: 0.72 },
  cardTop: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  cardTitle: {
    color: Colors.text,
    fontSize: 16,
    fontFamily: Fonts.sansSemi,
    letterSpacing: -0.2,
  },
  meta: { color: Colors.textMuted, marginTop: 3, fontSize: 12 },
  status: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: 1,
    backgroundColor: 'rgba(0,0,0,0.2)',
  },
  statusText: { fontSize: 10, fontWeight: '800', letterSpacing: 0.2 },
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
  quietDismiss: { alignItems: 'center', paddingVertical: 6 },
  quietDismissTxt: { color: Colors.textMuted, fontSize: 13, fontWeight: '600' },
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
