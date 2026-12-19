import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { Avatar } from '@/components/ui';
import { IntroNoteSheet } from '@/components/IntroNoteSheet';
import { ShareContactConfirm } from '@/components/ShareContactConfirm';
import {
  getPerson,
  isActionableReceivedIntro,
  type IntroRequest,
} from '@/constants/mockData';
import { Colors, Fonts, Radii, Spacing } from '@/constants/theme';
import { useApp } from '@/context/AppContext';
import { api, type NoteThreadDto } from '@/lib/api';
import { getApiToken } from '@/lib/circleAuth';
import { hasRealPhoto } from '@/lib/avatars';
import IntroductionsWeb from '@/components/web/IntroductionsPage';
import { useIsNarrowWeb } from '@/lib/useWebLayout';
import { hapticLight, hapticMedium, hapticSuccess, hapticWarning } from '@/lib/feedback';
import { introNoteLines, quoteIntroNote } from '@/lib/introNote';
import { PremiumBackdrop } from '@/components/PremiumBackdrop';
import { TabHeader } from '@/components/TabHeader';
import { PillGlide } from '@/components/motionPrimitives';
import { SwipeActionRow } from '@/components/SwipeActionRow';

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
      <View style={styles.faceSingle}>
        <Avatar
          initials={primary.initials}
          color={primary.color}
          photo={primary.photo}
          size={52}
        />
      </View>
    );
  }
  const secondary = faceFor(secondaryId, secondaryName || '');
  return (
    <View style={styles.faces}>
      <View style={styles.faceRing}>
        <Avatar
          initials={primary.initials}
          color={primary.color}
          photo={primary.photo}
          size={42}
        />
      </View>
      <View style={styles.faceSecond}>
        <Avatar
          initials={secondary.initials}
          color={secondary.color}
          photo={secondary.photo}
          size={42}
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

function IntroButton({
  title,
  onPress,
  tone = 'gold',
}: {
  title: string;
  onPress: () => void;
  tone?: 'gold' | 'quiet' | 'soft';
}) {
  return (
    <Pressable
      onPress={(e) => {
        e.stopPropagation?.();
        onPress();
      }}
      accessibilityRole="button"
      style={({ pressed }) => [
        styles.btn,
        tone === 'gold' && styles.btnGold,
        tone === 'quiet' && styles.btnQuiet,
        tone === 'soft' && styles.btnSoft,
        pressed && styles.btnPressed,
      ]}
    >
      <Text
        style={[
          styles.btnTxt,
          tone === 'gold' && styles.btnTxtGold,
          tone === 'quiet' && styles.btnTxtQuiet,
          tone === 'soft' && styles.btnTxtSoft,
        ]}
        numberOfLines={1}
      >
        {title}
      </Text>
    </Pressable>
  );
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
    showToast,
  } = useApp();
  const [tab, setTab] = useState<'received' | 'sent' | 'pulse'>('received');
  const [pillTab, setPillTab] = useState(tab);
  const [shareIntro, setShareIntro] = useState<IntroRequest | null>(null);
  const [shareBusy, setShareBusy] = useState(false);
  const [noteIntro, setNoteIntro] = useState<IntroRequest | null>(null);
  const [noteBusy, setNoteBusy] = useState(false);
  const [hiddenPulse, setHiddenPulse] = useState<string[]>([]);
  const [heldCount, setHeldCount] = useState(0);

  const refreshHeld = useCallback(async () => {
    const token = await getApiToken();
    if (!token) return;
    const res = await api.heldNotes(token);
    if (res.ok) setHeldCount(res.count);
  }, []);

  const closePulseThread = async (threadId?: string, peerId?: string) => {
    if (peerId) setHiddenPulse((prev) => (prev.includes(peerId) ? prev : [...prev, peerId]));
    if (!threadId) {
      showToast('Chat closed', { tone: 'warm' });
      return;
    }
    try {
      const token = await getApiToken();
      if (!token) return;
      const res = await api.closeNote(token, threadId);
      if (!res.ok) {
        showToast(res.error || 'Couldn’t close chat', { tone: 'error' });
        if (peerId) setHiddenPulse((prev) => prev.filter((id) => id !== peerId));
        return;
      }
      await refreshNotes();
      showToast('Chat closed', { tone: 'warm' });
    } catch {
      showToast('Couldn’t close chat', { tone: 'error' });
      if (peerId) setHiddenPulse((prev) => prev.filter((id) => id !== peerId));
    }
  };

  useFocusEffect(
    useCallback(() => {
      void refreshIntros();
      void refreshNotes();
      void refreshNetwork();
      void refreshHeld();
    }, [refreshIntros, refreshNotes, refreshNetwork, refreshHeld])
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

  const receivedWaiting = useMemo(
    () => dedupeIntros(intros.filter((i) => isActionableReceivedIntro(i))).length,
    [intros]
  );
  const pulseUnread = useMemo(() => notes.filter((n) => n.unread).length, [notes]);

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
    return 'Say hello and stay on topic.';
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

  const tabCount = (t: 'received' | 'sent' | 'pulse') => {
    if (t === 'received') return receivedWaiting;
    if (t === 'pulse') return pulseUnread;
    return 0;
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
        body="Add a short note for both people, or approve without one."
        placeholder="Short note"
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
      <TabHeader title="Intros" />

      <PillGlide
        value={pillTab}
        onChange={(next) => {
          hapticLight();
          setPillTab(next);
        }}
        onSettle={setTab}
        items={[
          { key: 'received', label: 'Received', count: tabCount('received') },
          { key: 'sent', label: 'Sent', count: tabCount('sent') },
          { key: 'pulse', label: 'Pulse', count: tabCount('pulse') },
        ]}
      />

      <ScrollView contentContainerStyle={{ paddingBottom: 120 }} showsVerticalScrollIndicator={false}>
        {tab === 'pulse' && heldCount > 0 ? (
          <Pressable
            onPress={() => {
              hapticLight();
              router.push('/pulse-held');
            }}
            style={styles.heldBanner}
            accessibilityRole="button"
            accessibilityLabel={`${heldCount} held for you`}
          >
            <Ionicons name="file-tray-outline" size={17} color={Colors.accent} />
            <Text style={styles.heldBannerTxt}>
              {heldCount} held for you · didn’t fit your topics
            </Text>
            <Ionicons name="chevron-forward" size={16} color={Colors.textMuted} />
          </Pressable>
        ) : null}
        {tab === 'pulse'
          ? messageable
              .filter((p) => !hiddenPulse.includes(p.id))
              .map((p) => {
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
                <SwipeActionRow
                  key={p.id}
                  right={{
                    label: 'Delete',
                    tone: 'danger',
                    auto: true,
                    onPress: () => {
                      hapticWarning();
                      void closePulseThread(thread?.id, p.id);
                    },
                  }}
                >
                  <Pressable
                    onPress={openPulse}
                    style={({ pressed }) => [styles.card, pressed && styles.cardPressed]}
                  >
                    <View style={styles.cardTop}>
                      <View style={styles.faceSingle}>
                        <Avatar
                          initials={(p.firstName[0] || '?').toUpperCase()}
                          photo={hasRealPhoto(p.photo) ? p.photo : thread ? notePhoto(thread) : ''}
                          size={52}
                        />
                      </View>
                      <View style={styles.cardCopy}>
                        <View style={styles.titleRow}>
                          <Text style={styles.cardTitle} numberOfLines={1}>
                            {p.firstName || p.name}
                          </Text>
                          {thread?.unread ? <View style={styles.noteUnread} /> : null}
                        </View>
                        <Text style={styles.cardSub} numberOfLines={2}>
                          {thread ? noteLine(thread) : 'Open a Pulse'}
                        </Text>
                      </View>
                    </View>
                    <View style={styles.actionRow}>
                      <IntroButton title="Message" tone="soft" onPress={openPulse} />
                    </View>
                  </Pressable>
                </SwipeActionRow>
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
                ['approved', 'connected'].includes(tone) && item.viewerRole !== 'bridge';

              const openProfile = () => {
                if (!profileId) return;
                hapticLight();
                router.push(`/person/${profileId}`);
              };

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
                <Pressable
                  key={item.id}
                  onPress={openProfile}
                  style={({ pressed }) => [
                    styles.card,
                    canAct && styles.cardLive,
                    tone === 'rejected' && styles.cardDim,
                    pressed && styles.cardPressed,
                  ]}
                >
                  <View style={styles.cardTop}>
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
                    <View style={styles.cardCopy}>
                      <View style={styles.titleRow}>
                        <Text style={styles.cardTitle} numberOfLines={1}>
                          {title}
                        </Text>
                        {!canAct ? (
                          <View
                            style={[
                              styles.statusPill,
                              tone === 'connected' && styles.statusPillConnected,
                              tone === 'approved' && styles.statusPillApproved,
                              tone === 'rejected' && styles.statusPillDismissed,
                            ]}
                          >
                            <Text
                              style={[
                                styles.status,
                                tone === 'connected' && styles.statusConnected,
                                tone === 'approved' && styles.statusApproved,
                              ]}
                            >
                              {statusLabel(tone)}
                            </Text>
                          </View>
                        ) : (
                          <View style={styles.statusPillLive}>
                            <Text style={styles.statusLive}>Needs you</Text>
                          </View>
                        )}
                      </View>
                      <Text style={styles.cardSub} numberOfLines={2}>
                        {line}
                      </Text>
                    </View>
                  </View>

                  {noteLines.length > 0 ? (
                    <View style={styles.noteBlock}>
                      {noteLines.map((n) => (
                        <Text
                          key={`${item.id}-${n.label}-${n.text}`}
                          style={styles.noteQuote}
                          numberOfLines={3}
                        >
                          <Text style={styles.noteLabel}>{n.label}  </Text>
                          {quoteIntroNote(n.text)}
                        </Text>
                      ))}
                    </View>
                  ) : null}

                  {canAct ? (
                    <View style={styles.actions}>
                      <IntroButton
                        title={item.status === 'awaiting_target' ? 'Open Pulse' : 'Approve'}
                        tone="gold"
                        onPress={() => onTapShareOrApprove(item)}
                      />
                      <View style={styles.actionPair}>
                        <IntroButton
                          title="Dismiss"
                          tone="quiet"
                          onPress={() => void onRespond(item.id, 'decline')}
                        />
                        {showNoteApprove ? (
                          <IntroButton
                            title="With a note"
                            tone="soft"
                            onPress={() => {
                              hapticLight();
                              setNoteIntro(item);
                            }}
                          />
                        ) : null}
                      </View>
                    </View>
                  ) : (
                    <View style={styles.actionRow}>
                      {profileId ? (
                        <IntroButton title="Profile" tone="quiet" onPress={openProfile} />
                      ) : null}
                      {canMessageIntro ? (
                        <IntroButton title="Message" tone="soft" onPress={openMessage} />
                      ) : null}
                    </View>
                  )}
                </Pressable>
              );
            })}

        {tab === 'pulse' && messageable.length === 0 ? (
          <View style={styles.emptyWrap}>
            <Text style={styles.emptyTitle}>No Pulse yet</Text>
            <Text style={styles.empty}>People you can message show up here.</Text>
          </View>
        ) : null}
        {tab !== 'pulse' && list.length === 0 ? (
          <View style={styles.emptyWrap}>
            <Text style={styles.emptyTitle}>
              {tab === 'received' ? 'Nothing waiting' : 'Nothing sent yet'}
            </Text>
            <Text style={styles.empty}>
              {tab === 'received'
                ? 'Intro asks land here when someone wants a connection.'
                : 'Asks you send will stay here until they resolve.'}
            </Text>
          </View>
        ) : null}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  heldBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginHorizontal: 16,
    marginTop: 10,
    marginBottom: 4,
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: 14,
    backgroundColor: Colors.accentSoft,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Colors.borderStrong,
  },
  heldBannerTxt: { flex: 1, color: Colors.text, fontSize: 14, fontWeight: '600' },
  screen: { flex: 1, backgroundColor: Colors.bg, paddingHorizontal: Spacing.lg },
  tabs: {
    flexDirection: 'row',
    backgroundColor: 'rgba(22,20,18,0.92)',
    borderRadius: Radii.full,
    borderWidth: 1,
    borderColor: 'rgba(214, 180, 119, 0.22)',
    padding: 4,
    marginBottom: 16,
    gap: 4,
  },
  tab: {
    flex: 1,
    minWidth: 0,
    paddingVertical: 9,
    paddingHorizontal: 6,
    borderRadius: Radii.full,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: 6,
  },
  tabActive: { backgroundColor: Colors.accent },
  tabText: { color: Colors.textSecondary, fontFamily: Fonts.sansSemi, fontSize: 13 },
  tabTextActive: { color: Colors.bg },
  tabCount: {
    minWidth: 18,
    height: 18,
    paddingHorizontal: 5,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(214, 180, 119, 0.18)',
  },
  tabCountActive: { backgroundColor: 'rgba(11, 11, 11, 0.16)' },
  tabCountText: {
    color: Colors.accent,
    fontFamily: Fonts.sansSemi,
    fontSize: 11,
  },
  tabCountTextActive: { color: Colors.bg },
  card: {
    backgroundColor: '#141210',
    borderRadius: 24,
    borderWidth: 1,
    borderColor: 'rgba(244, 240, 232, 0.08)',
    padding: 16,
    marginBottom: 12,
  },
  cardLive: {
    borderColor: 'rgba(214, 180, 119, 0.34)',
    backgroundColor: '#171410',
  },
  cardDim: { opacity: 0.78 },
  cardPressed: { opacity: 0.92 },
  cardTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  cardCopy: { flex: 1, minWidth: 0 },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minWidth: 0,
  },
  cardTitle: {
    color: Colors.text,
    fontFamily: Fonts.sansSemi,
    fontSize: 17,
    lineHeight: 22,
    letterSpacing: -0.2,
    flexShrink: 1,
  },
  cardSub: {
    color: Colors.textSecondary,
    fontFamily: Fonts.sans,
    fontSize: 13,
    lineHeight: 18,
    marginTop: 3,
  },
  faceSingle: {
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(214, 180, 119, 0.28)',
  },
  faces: {
    width: 72,
    height: 56,
    justifyContent: 'center',
  },
  faceRing: {
    borderRadius: 23,
  },
  faceSecond: {
    position: 'absolute',
    left: 26,
    top: 7,
    borderRadius: 23,
    borderWidth: 2,
    borderColor: '#141210',
  },
  statusPill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: Radii.full,
    backgroundColor: 'rgba(244,240,232,0.06)',
    flexShrink: 0,
  },
  statusPillConnected: {
    backgroundColor: 'rgba(52,211,153,0.14)',
  },
  statusPillApproved: {
    backgroundColor: 'rgba(214, 180, 119, 0.14)',
  },
  statusPillDismissed: {
    backgroundColor: 'rgba(201, 123, 123, 0.12)',
  },
  statusPillLive: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: Radii.full,
    backgroundColor: 'rgba(214, 180, 119, 0.16)',
    flexShrink: 0,
  },
  status: {
    color: Colors.textMuted,
    fontFamily: Fonts.sansSemi,
    fontSize: 11,
  },
  statusConnected: { color: Colors.success },
  statusApproved: { color: Colors.accent },
  statusLive: {
    color: Colors.accent,
    fontFamily: Fonts.sansSemi,
    fontSize: 11,
  },
  noteBlock: {
    marginTop: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 16,
    backgroundColor: 'rgba(244, 240, 232, 0.04)',
    borderWidth: 1,
    borderColor: 'rgba(244, 240, 232, 0.06)',
    gap: 6,
  },
  noteQuote: {
    color: Colors.textSecondary,
    fontSize: 13,
    lineHeight: 18,
    fontFamily: Fonts.sans,
  },
  noteLabel: {
    color: Colors.accent,
    fontFamily: Fonts.sansSemi,
    fontSize: 12,
  },
  actions: {
    marginTop: 14,
    gap: 8,
  },
  actionRow: {
    marginTop: 14,
    flexDirection: 'row',
    gap: 8,
  },
  actionPair: {
    flexDirection: 'row',
    gap: 8,
  },
  btn: {
    minHeight: 44,
    borderRadius: Radii.full,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 14,
    borderWidth: 1,
  },
  btnGold: {
    backgroundColor: Colors.accent,
    borderColor: Colors.accent,
  },
  btnQuiet: {
    flex: 1,
    backgroundColor: 'transparent',
    borderColor: 'rgba(244, 240, 232, 0.14)',
  },
  btnSoft: {
    flex: 1,
    backgroundColor: 'rgba(214, 180, 119, 0.1)',
    borderColor: 'rgba(214, 180, 119, 0.42)',
  },
  btnPressed: { opacity: 0.82, transform: [{ scale: 0.985 }] },
  btnTxt: {
    fontFamily: Fonts.sansSemi,
    fontSize: 14,
    letterSpacing: 0.1,
  },
  btnTxtGold: { color: '#1A140C' },
  btnTxtQuiet: { color: Colors.textSecondary },
  btnTxtSoft: { color: Colors.accent },
  emptyWrap: {
    marginTop: 48,
    alignItems: 'center',
    paddingHorizontal: 18,
  },
  emptyTitle: {
    color: Colors.text,
    fontFamily: Fonts.sansSemi,
    fontSize: 16,
    marginBottom: 6,
  },
  empty: {
    color: Colors.textMuted,
    textAlign: 'center',
    fontFamily: Fonts.sans,
    fontSize: 14,
    lineHeight: 20,
  },
  noteUnread: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: Colors.accent,
  },
});
