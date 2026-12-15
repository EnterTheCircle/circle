import type { IntroRequest } from '@/constants/mockData';

type NoteLike = { peer?: { id?: string }; status?: string };

type Messageable = {
  id: string;
  degree?: number;
  layer?: string | null;
};

/** Open Notes thread — can send or waiting on their reply. */
export function hasActiveMessageLink(
  peerId: string | undefined,
  notes: NoteLike[] | undefined
): boolean {
  if (!peerId) return false;
  return (notes || []).some((n) => n.peer?.id === peerId && n.status === 'open');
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

/**
 * Who can open Notes: mutual Circle Direct, or an intro that already opened
 * a channel (`channel_open` / `accepted`). Not mid-approval (`awaiting_target`).
 * Known soft-adds never unlock Notes without an intro channel.
 */
export function canMessagePerson(
  person: Messageable | undefined | null,
  intros: IntroRequest[] | undefined
): boolean {
  if (!person?.id) return false;
  if (person.degree === 1 && person.layer !== 'known') return true;
  return (intros || []).some(
    (i) =>
      (i.toId === person.id || i.fromId === person.id) &&
      (i.status === 'accepted' || i.status === 'channel_open')
  );
}

/**
 * Allow “ask for intro to X” only when there’s no live chat with X
 * and no intro already in flight. After notes close/expire, ask is back.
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
