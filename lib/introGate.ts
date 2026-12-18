import { getPerson, personBridges, type IntroRequest, type Person } from '@/constants/mockData';

type NoteLike = {
  peer?: { id?: string };
  status?: string;
  relationshipEnded?: boolean;
  updatedAt?: number;
  messages?: { createdAt?: number }[];
};

type Messageable = {
  id: string;
  degree?: number;
  layer?: string | null;
};

/** Open Pulse thread — can send or waiting on their reply. */
export function hasActiveMessageLink(
  peerId: string | undefined,
  notes: NoteLike[] | undefined
): boolean {
  if (!peerId) return false;
  return (notes || []).some(
    (n) =>
      n.peer?.id === peerId &&
      n.status === 'open' &&
      !n.relationshipEnded
  );
}

/** Deliberately closed Pulse — history exists, but the chat is not live. */
export function hasClosedMessageLink(
  peerId: string | undefined,
  notes: NoteLike[] | undefined
): boolean {
  if (!peerId) return false;
  return (notes || []).some((n) => n.peer?.id === peerId && n.status === 'closed');
}

/** Already waiting on an intro to this person. */
export function hasPendingIntroTo(
  peerId: string | undefined,
  intros: IntroRequest[] | undefined
): boolean {
  return !!pendingIntroAsk(peerId, intros);
}

/** The in-flight ask to meet this person (if any). */
export function pendingIntroAsk(
  peerId: string | undefined,
  intros: IntroRequest[] | undefined
): IntroRequest | undefined {
  if (!peerId) return undefined;
  return (intros || []).find(
    (i) =>
      i.toId === peerId &&
      i.type === 'sent' &&
      (i.status === 'pending' || i.status === 'awaiting_target')
  );
}

/** Toast when they tap Get introduced while an ask is already out. */
export function pendingIntroAskMessage(
  intro: IntroRequest | undefined,
  targetName?: string
): string {
  const bridge =
    (intro?.bridgeName || intro?.mutual || 'them').trim().split(/\s+/)[0] || 'them';
  const target =
    (targetName || intro?.toName || 'them').trim().split(/\s+/)[0] || 'them';
  return `Already asked ${bridge} to introduce you to ${target}`;
}

/** Prior intro already opened a channel with this person. */
export function hasOpenIntroChannel(
  peerId: string | undefined,
  intros: IntroRequest[] | undefined
): boolean {
  if (!peerId) return false;
  return (intros || []).some(
    (i) =>
      (i.toId === peerId || i.fromId === peerId) &&
      (i.status === 'accepted' || i.status === 'channel_open')
  );
}

/** True mutual Circle Direct (not Known soft-add). */
export function isDirectCircle(person: Messageable | undefined | null): boolean {
  return !!person?.id && person.degree === 1 && person.layer !== 'known';
}

function closedThreadAt(
  peerId: string | undefined,
  notes: NoteLike[] | undefined
): number | null {
  if (!peerId) return null;
  const closed = (notes || []).find(
    (n) => n.peer?.id === peerId && n.status === 'closed'
  );
  if (!closed) return null;
  if (closed.updatedAt) return closed.updatedAt;
  const last = closed.messages?.[closed.messages.length - 1]?.createdAt;
  return last || 0;
}

/** A later intro reopened the channel after this Pulse was closed. */
export function hasIntroAfterClosedPulse(
  peerId: string | undefined,
  intros: IntroRequest[] | undefined,
  notes: NoteLike[] | undefined
): boolean {
  const closedAt = closedThreadAt(peerId, notes);
  if (closedAt == null || !peerId) return false;
  return (intros || []).some(
    (i) =>
      (i.toId === peerId || i.fromId === peerId) &&
      (i.status === 'accepted' || i.status === 'channel_open') &&
      (i.createdAt || 0) > closedAt
  );
}

/**
 * Who can open Pulse: mutual Circle Direct, or an intro that already opened
 * a channel (`channel_open` / `accepted`). Not mid-approval (`awaiting_target`).
 * Known soft-adds never unlock Pulse without an intro channel.
 * Direct Circle can always Message. After an intro Pulse is closed, Message
 * waits for a new accepted intro.
 */
export function canMessagePerson(
  person: Messageable | undefined | null,
  intros: IntroRequest[] | undefined,
  notes?: NoteLike[] | undefined
): boolean {
  if (!person?.id) return false;
  if (isDirectCircle(person)) return true;
  if (hasActiveMessageLink(person.id, notes)) return true;
  if (hasClosedMessageLink(person.id, notes)) {
    return hasIntroAfterClosedPulse(person.id, intros, notes);
  }
  return hasOpenIntroChannel(person.id, intros);
}

/** Warm tip when Message is visible but gated behind an intro. */
export function askIntroToMessageTip(name?: string | null): string {
  const first = String(name || '')
    .trim()
    .split(/\s+/)[0];
  if (!first || /^them$/i.test(first) || /^confidential$/i.test(first)) {
    return 'Ask your Circle to introduce you before you can message them.';
  }
  return `Ask your Circle to introduce you to ${first} to message them.`;
}

/** They still accept asks to be introduced. */
export function allowsIntroRequests(
  person?: { allowIntroRequests?: boolean } | null
): boolean {
  return person?.allowIntroRequests !== false;
}

/** They still accept asks to make an introduction. */
export function allowsMakingIntros(
  person?: { allowIntroRequests?: boolean; allowMakeIntros?: boolean } | null
): boolean {
  if (!person) return true;
  if (person.allowMakeIntros === false) return false;
  if (person.allowMakeIntros == null && person.allowIntroRequests === false) return false;
  return true;
}

export function introOptOutMessage(
  target?: { allowIntroRequests?: boolean; firstName?: string; name?: string } | null,
  bridge?: { allowIntroRequests?: boolean; allowMakeIntros?: boolean; firstName?: string; name?: string } | null
): string | null {
  if (target && !allowsIntroRequests(target)) {
    const name = (target.firstName || target.name || 'They').trim().split(/\s+/)[0];
    return `${name} is not taking intro requests`;
  }
  if (bridge && !allowsMakingIntros(bridge)) {
    const name = (bridge.firstName || bridge.name || 'They').trim().split(/\s+/)[0];
    return `${name} is not making introductions`;
  }
  return null;
}

/** Bridges who still make introductions. */
export function eligibleIntroBridges(
  person: Person,
  preferBridgeId?: string
): { id: string; name: string }[] {
  const list = personBridges(person);
  const withPrefer =
    preferBridgeId && !list.some((b) => b.id === preferBridgeId)
      ? (() => {
          const live = getPerson(preferBridgeId);
          return live
            ? [{ id: live.id, name: live.name }, ...list]
            : [{ id: preferBridgeId, name: 'Mutual' }, ...list];
        })()
      : list;
  return withPrefer.filter((b) => {
    if (!b.id) return true;
    return allowsMakingIntros(getPerson(b.id));
  });
}

export function hasEligibleIntroBridge(person: Person, preferBridgeId?: string): boolean {
  return eligibleIntroBridges(person, preferBridgeId).length > 0;
}

/**
 * Allow sending a new intro ask.
 * Pending asks block a duplicate send (UI still shows a dimmed Get introduced).
 * After a closed Pulse with no pending ask, they can request again.
 */
export function canRequestIntroTo(
  peerId: string | undefined,
  notes: NoteLike[] | undefined,
  intros: IntroRequest[] | undefined
): boolean {
  if (!peerId) return false;
  if (hasActiveMessageLink(peerId, notes)) return false;
  if (hasPendingIntroTo(peerId, intros)) return false;
  return true;
}

/**
 * Show the Get introduced control (active or dimmed) whenever they’d want it —
 * not while a live Pulse is open.
 */
export function shouldShowAskIntro(
  peerId: string | undefined,
  notes: NoteLike[] | undefined
): boolean {
  if (!peerId) return false;
  return !hasActiveMessageLink(peerId, notes);
}
