import type { IntroRequest } from '@/constants/mockData';

type NoteLike = {
  peer?: { id?: string };
  status?: string;
  relationshipEnded?: boolean;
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

/** Deliberately closed Pulse — Message stays off until a new channel opens. */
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

/**
 * Who can open Pulse: mutual Circle Direct, or an intro that already opened
 * a channel (`channel_open` / `accepted`). Not mid-approval (`awaiting_target`).
 * Known soft-adds never unlock Pulse without an intro channel.
 * Closed chats hide Message only for intro peers (need a fresh intro).
 * Direct Circle can always Message — closing doesn’t remove that right.
 */
export function canMessagePerson(
  person: Messageable | undefined | null,
  intros: IntroRequest[] | undefined,
  notes?: NoteLike[] | undefined
): boolean {
  if (!person?.id) return false;
  if (isDirectCircle(person)) return true;
  if (hasClosedMessageLink(person.id, notes)) return false;
  return hasOpenIntroChannel(person.id, intros);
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
