import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Avatar } from '@/components/ui';
import { ListCta, PersonListCard } from '@/components/PersonListCard';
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
import { introNoteLines, quoteIntroNote } from '@/lib/introNote';
import { PremiumBackdrop } from '@/components/PremiumBackdrop';
import { Logo } from '@/components/Logo';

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

/** Person-first title. */
function introIdentityOpen(item: IntroRequest) {
  return item.status === 'accepted' || item.status === 'channel_open';
}

function sentTargetName(item: IntroRequest) {
  if (item.targetConfidential && !introIdentityOpen(item)) return 'Confidential';
  return item.toName || firstName(item.toName);
}

function cardTitle(item: IntroRequest, tab: 'received' | 'sent'): string {
  if (tab === 'sent') return sentTargetName(item);
  if (item.viewerRole === 'target') return item.fromName || firstName(item.fromName);
  if (item.viewerRole === 'bridge') return item.fromName || firstName(item.fromName);
  return sentTargetName(item);
}

/** Plain-language status of what happened / what’s next. */
function subtitle(item: IntroRequest, tab: 'received' | 'sent', tone: StatusTone): string {
  const bridge = firstName(item.bridgeName || item.mutual || 'them');
  const target = firstName(sentTargetName(item));
  const from = firstName(item.fromName);

  if (tab === 'sent') {
    if (tone === 'pending') return `Pending · asked ${bridge} for an intro`;
    if (tone === 'approved') return `Approved · waiting on ${target}`;
    if (tone === 'connected') return `Intro from ${bridge}`;
    if (tone === 'rejected') return `${bridge} passed`;
    return statusLabel(tone);
  }
  if (item.viewerRole === 'target') {
    if (tone === 'approved') return `${from} wants to meet you`;
    if (tone === 'connected') return `Pulse is open`;
    if (tone === 'rejected') return `You dismissed this intro`;
    return `Pending · ${from} via ${bridge}`;
  }
  if (tone === 'pending') return `Pending · introduce them to ${target}`;
  if (tone === 'approved') return `Approved · waiting on ${target}`;
  if (tone === 'connected') return `Introduced ${from} and ${target}`;
  if (tone === 'rejected') return `Asked about ${target}`;
  return statusLabel(tone);
}

/** The person named on the card — photo, title, and Profile all match. */
function cardPersonId(item: IntroRequest, tab: 'received' | 'sent'): string | undefined {
  if (tab === 'sent') return item.toId || item.fromId;
  if (item.viewerRole === 'target') return item.fromId;
  if (item.viewerRole === 'bridge') return item.fromId || item.toId;
  return item.toId || item.fromId;
}

function faceFor(id: string | undefined, name: string, hidden = false) {
  if (hidden || name === 'Confidential') {
    return { initials: '?', color: '#64748B', photo: undefined };
  }
  const person = id ? getPerson(id) : undefined;
  return {
    initials: person?.initials || (name.trim()[0] || '?').toUpperCase(),
    color: person?.color,
    photo: person?.photo,
  };
}

function IntroFaces({
  primaryId,
  primaryName,
  secondaryId,
  secondaryName,
  hidePrimary,
}: {
  primaryId?: string;
  primaryName: string;
  secondaryId?: string;
  secondaryName?: string;
  hidePrimary?: boolean;
}) {
  const primary = faceFor(primaryId, primaryName, hidePrimary);
  if (!secondaryId && !secondaryName) {
    return (
      <Avatar
        initials={primary.initials}
        color={primary.color}
        photo={primary.photo}
        size={46}
      />
    );
  }
  const secondary = faceFor(secondaryId, secondaryName || '');
  return (
    <View style={styles.faces}>
      <Avatar
        initials={primary.initials}
        color={primary.color}
        photo={primary.photo}
        size={38}
      />
      <View style={styles.faceSecond}>
        <Avatar
          initials={secondary.initials}
          color={secondary.color}
          photo={secondary.photo}
          size={38}
        />
      </View>
    </View>
  );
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
    refreshNetwork,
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
      void refreshNetwork();
    }, [refreshIntros, refreshNotes, refreshNetwork])
  );

  useEffect(() => {
    void refreshIntros();
    void refreshNotes();
    void refreshNetwork();
  }, [refreshIntros, refreshNotes, refreshNetwork]);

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
        title={`Approve intro with ${firstName(noteIntro?.fromName || 'them')}`}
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
      <View style={styles.header}>
        <Logo size={28} markOnly />
        <Text style={styles.title}>Intros</Text>
      </View>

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
              const openPulse = () => {
                hapticLight();
                if (thread?.id && thread.status !== 'expired') {
                  router.push(`/pulse/${thread.id}`);
                } else
                  router.push({
                    pathname: '/pulse/[id]',
                    params: { id: 'new', peerId: p.id },
                  });
              };
              return (
                <PersonListCard
                  key={p.id}
                  avatar={
                    <Avatar
                      initials={(p.firstName[0] || '?').toUpperCase()}
                      photo={hasRealPhoto(p.photo) ? p.photo : thread ? notePhoto(thread) : ''}
                      size={44}
                    />
                  }
                  title={p.firstName || p.name}
                  subtitle={thread ? noteLine(thread) : 'Pulse'}
                  right={
                    <>
                      {thread?.unread ? <View style={styles.noteUnread} /> : null}
                      <ListCta title="Message" variant="outline" onPress={openPulse} />
                    </>
                  }
                  onPress={openPulse}
                />
              );
            })
          : list.map((item) => {
          const canAct = tab === 'received' && isActionableReceivedIntro(item);
          const tone = statusTone(item);
          const title = cardTitle(item, tab);
          const line = subtitle(item, tab, tone);
          const profileId = cardPersonId(item, tab);
          const noteLines = introNoteLines(item, tab);
          const showNoteApprove = canAct && item.status !== 'awaiting_target';
          const pairBridge = item.viewerRole === 'bridge';
          const canMessageIntro =
            ['approved', 'connected'].includes(tone) &&
            item.viewerRole !== 'bridge';

          const avatar = (
            <IntroFaces
              primaryId={profileId}
              primaryName={title}
              secondaryId={pairBridge ? item.toId : undefined}
              secondaryName={pairBridge ? item.toName : undefined}
              hidePrimary={
                tab === 'sent' &&
                !!item.targetConfidential &&
                !introIdentityOpen(item)
              }
            />
          );

          const openMessage = () => {
            hapticLight();
            const peerId = item.viewerRole === 'target' ? item.fromId : item.toId;
            if (!peerId) return;
            router.push({
              pathname: '/pulse/[id]',
              params: { id: 'new', peerId, introId: item.id },
            });
          };

          return (
            <PersonListCard
              key={item.id}
              avatar={avatar}
              title={title}
              subtitle={line}
              badge={
                canAct ? null : (
                  <View
                    style={[
                      styles.statusPill,
                      tone === 'connected' && styles.statusPillConnected,
                    ]}
                  >
                    <Text
                      style={[
                        styles.status,
                        tone === 'connected' && styles.statusConnected,
                      ]}
                    >
                      {statusLabel(tone)}
                    </Text>
                  </View>
                )
              }
              right={
                canAct ? (
                  <>
                    <ListCta
                      title="Dismiss"
                      variant="outline"
                      onPress={() => void onRespond(item.id, 'decline')}
                    />
                    <ListCta
                      title={item.status === 'awaiting_target' ? 'Open Pulse' : 'Approve'}
                      onPress={() => onTapShareOrApprove(item)}
                    />
                  </>
                ) : canMessageIntro ? (
                  <>
                    {profileId ? (
                      <ListCta
                        title="Profile"
                        variant="outline"
                        onPress={() => {
                          hapticLight();
                          router.push(`/person/${profileId}`);
                        }}
                      />
                    ) : null}
                    <ListCta title="Message" variant="outline" onPress={openMessage} />
                  </>
                ) : profileId ? (
                  <ListCta
                    title="Profile"
                    variant="outline"
                    onPress={() => {
                      hapticLight();
                      router.push(`/person/${profileId}`);
                    }}
                  />
                ) : null
              }
              footer={
                noteLines.length > 0 || showNoteApprove ? (
                  <>
                    {noteLines.map((n) => (
                      <Text key={`${item.id}-${n.label}-${n.text}`} style={styles.noteQuote} numberOfLines={2}>
                        <Text style={styles.noteLabel}>{n.label} · </Text>
                        {quoteIntroNote(n.text)}
                      </Text>
                    ))}
                    {showNoteApprove ? (
                      <ListCta
                        title="Approve with a note"
                        variant="outline"
                        onPress={() => {
                          hapticLight();
                          setNoteIntro(item);
                        }}
                      />
                    ) : null}
                  </>
                ) : null
              }
              onPress={() => {
                if (!profileId) return;
                hapticLight();
                router.push(`/person/${profileId}`);
              }}
            />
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
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 14,
  },
  title: {
    color: Colors.text,
    fontSize: 28,
    fontFamily: Fonts.serifBold,
  },
  tabs: {
    flexDirection: 'row',
    backgroundColor: 'rgba(22,20,18,0.9)',
    borderRadius: Radii.full,
    borderWidth: 1,
    borderColor: Colors.borderStrong,
    padding: 4,
    marginBottom: 16,
    gap: 4,
  },
  tab: { flex: 1, paddingVertical: 10, borderRadius: Radii.full, alignItems: 'center', minWidth: 0 },
  tabActive: { backgroundColor: Colors.accent },
  tabText: { color: Colors.textSecondary, fontFamily: Fonts.sansSemi, fontSize: 13 },
  tabTextActive: { color: Colors.bg },
  faces: {
    width: 62,
    height: 46,
    justifyContent: 'center',
  },
  faceSecond: {
    position: 'absolute',
    left: 22,
    top: 4,
    borderRadius: 21,
    borderWidth: 2,
    borderColor: Colors.bgCard,
  },
  statusPill: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: Radii.full,
    backgroundColor: 'rgba(244,240,232,0.06)',
    flexShrink: 0,
  },
  statusPillConnected: {
    backgroundColor: 'rgba(52,211,153,0.14)',
  },
  status: {
    color: Colors.textMuted,
    fontFamily: Fonts.sansSemi,
    fontSize: 11,
  },
  statusConnected: { color: Colors.success },
  noteQuote: {
    color: Colors.textSecondary,
    fontSize: 13,
    lineHeight: 18,
    marginTop: 8,
    fontFamily: Fonts.sans,
  },
  noteLabel: {
    color: Colors.textMuted,
    fontFamily: Fonts.sansSemi,
    fontSize: 11,
  },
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
