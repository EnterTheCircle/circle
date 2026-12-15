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
  if (!peerId) return false;
  return (intros || []).some(
    (i) =>
      i.toId === peerId &&
      i.type === 'sent' &&
      (i.status === 'pending' || i.status === 'awaiting_target')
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
  return (intros || []).some(
    (i) =>
      (i.toId === person.id || i.fromId === person.id) &&
      (i.status === 'accepted' || i.status === 'channel_open')
  );
}

/**
 * Allow “ask for intro to X” when there’s no live chat and no intro in flight.
 * After a Pulse is closed (or the link ended), Get introduced must come back
 * so a new channel can open — prior channel_open intros do not block this.
 */
export function canRequestIntroTo(
  peerId: string | undefined,
  notes: NoteLike[] | undefined,
  intros: IntroRequest[] | undefined
): boolean {
  if (!peerId) return false;
  // Closed / ended Pulse → ask is the path back. Don't let a stale "open"
  // flag on a dead thread hide the CTA.
  if (hasClosedMessageLink(peerId, notes)) return !hasPendingIntroTo(peerId, intros);
  if (hasActiveMessageLink(peerId, notes)) return false;
  if (hasPendingIntroTo(peerId, intros)) return false;
  return true;
}
