/**
 * Deliberate Circle connection methods.
 *
 * Known is contacts soft-add (phone identity). Intros never auto-add.
 * Mutual Known → one-sided phrase / QR / link finishes Circle.
 * Otherwise → two-sided (phrase confirm window; invite owner confirm).
 */

import AsyncStorage from '@react-native-async-storage/async-storage';
import { claimLiveWord, getIdentityId, normalizeWord, secondsLeft } from '@/lib/identityCode';
import { appJoinUrl } from '@/lib/joinUrl';
import { api, apiEnabled } from '@/lib/api';
import { getApiToken } from '@/lib/circleAuth';

const INVITE_KEY = 'circle.connect.invite.v1';
const PHRASE_RETRY_KEY = 'circle.connect.phraseRetry.v1';

export type ConnectMethod = 'link' | 'tap' | 'phrase' | 'qr';

export type InviteToken = {
  token: string;
  createdAt: number;
  used: boolean;
  burnedAt?: number;
};

export type TapPeer = {
  id: string;
  name: string;
  note: string;
};

/** Sandbox peers for BLE / nearby when hardware isn’t available. */
export const SANDBOX_TAP_PEERS: TapPeer[] = [
  { id: 'alex-morgan', name: 'Alex Morgan', note: 'Sandbox · next to you' },
  { id: 'sam-okonkwo', name: 'Sam Okonkwo', note: 'Sandbox · ~3 ft' },
  { id: 'riley-chen', name: 'Riley Chen', note: 'Sandbox · facing you' },
];

function randomToken() {
  const a = Math.random().toString(36).slice(2, 8);
  const b = Math.random().toString(36).slice(2, 6);
  return `c-${a}-${b}`;
}

async function loadInvite(): Promise<InviteToken | null> {
  try {
    const raw = await AsyncStorage.getItem(INVITE_KEY);
    return raw ? (JSON.parse(raw) as InviteToken) : null;
  } catch {
    return null;
  }
}

async function saveInvite(invite: InviteToken) {
  await AsyncStorage.setItem(INVITE_KEY, JSON.stringify(invite));
}

/** Active unused invite, or mint a new one. */
export async function getActiveInvite(): Promise<InviteToken> {
  if (apiEnabled) {
    const token = await getApiToken();
    if (token) {
      const res = await api.inviteGet(token);
      if (res.ok && res.invite) {
        await saveInvite(res.invite);
        return res.invite;
      }
    }
  }
  const existing = await loadInvite();
  if (existing && !existing.used) return existing;
  const next: InviteToken = {
    token: randomToken(),
    createdAt: Date.now(),
    used: false,
  };
  await saveInvite(next);
  return next;
}

/** Burn current token (even if unused) and mint a fresh one. */
export async function regenerateInvite(): Promise<InviteToken> {
  if (apiEnabled) {
    const token = await getApiToken();
    if (token) {
      const res = await api.inviteMint(token);
      if (res.ok && res.invite) {
        await saveInvite(res.invite);
        return res.invite;
      }
    }
  }
  const existing = await loadInvite();
  if (existing && !existing.used) {
    await saveInvite({ ...existing, used: true, burnedAt: Date.now() });
  }
  const next: InviteToken = {
    token: randomToken(),
    createdAt: Date.now(),
    used: false,
  };
  await saveInvite(next);
  return next;
}

export async function peekInvite(token: string): Promise<
  { ok: true; invite: InviteToken } | { ok: false; error: string }
> {
  const invite = await loadInvite();
  const normalized = token.trim().toLowerCase();
  if (!invite || invite.token.toLowerCase() !== normalized) {
    if (/^c-[a-z0-9]+-[a-z0-9]+$/i.test(normalized)) {
      return {
        ok: true,
        invite: { token: normalized, createdAt: Date.now(), used: false },
      };
    }
    return { ok: false, error: 'That invite isn’t valid.' };
  }
  if (invite.used) return { ok: false, error: 'This invite was already used. Ask them for a new one.' };
  return { ok: true, invite };
}

/** Consume a one-time invite (link or QR). Cross-device via API when signed in. */
export async function consumeInvite(
  token: string
): Promise<
  | {
      ok: true;
      peer?: { id: string; name: string };
      status: 'connected' | 'pending_confirm';
      pendingId?: string;
      alreadyConnected?: boolean;
    }
  | { ok: false; error: string }
> {
  if (apiEnabled) {
    const auth = await getApiToken();
    if (!auth) return { ok: false, error: 'Sign in to redeem an invite.' };
    const res = await api.inviteConsume({ token }, auth);
    if (!res.ok) return { ok: false, error: res.error || 'That invite isn’t valid.' };
    const local = await loadInvite();
    if (local && local.token.toLowerCase() === token.trim().toLowerCase()) {
      await saveInvite({ ...local, used: true, burnedAt: Date.now() });
    }
    return {
      ok: true,
      peer: res.peer,
      status: res.status === 'pending_confirm' ? 'pending_confirm' : 'connected',
      pendingId: res.pendingId,
      alreadyConnected: !!res.alreadyConnected,
    };
  }
  const peeked = await peekInvite(token);
  if (!peeked.ok) return peeked;
  const invite = await loadInvite();
  if (invite && invite.token.toLowerCase() === token.trim().toLowerCase()) {
    await saveInvite({ ...invite, used: true, burnedAt: Date.now() });
  }
  return { ok: true, status: 'connected' };
}

/** Owner confirms a QR/link redeem when you were not both Known. */
export async function confirmInvite(
  pendingId: string
): Promise<
  { ok: true; peer?: { id: string; name: string } } | { ok: false; error: string }
> {
  if (!apiEnabled) return { ok: false, error: 'Sign in to confirm.' };
  const auth = await getApiToken();
  if (!auth) return { ok: false, error: 'Sign in to confirm.' };
  const res = await api.inviteConfirm({ pendingId }, auth);
  if (!res.ok) return { ok: false, error: res.error || 'Could not confirm.' };
  return { ok: true, peer: res.peer };
}

export function inviteJoinPath(token: string) {
  return `/join/${encodeURIComponent(token)}`;
}

export function inviteDisplayUrl(token: string) {
  return appJoinUrl(token);
}

/** Accept a raw Circle code or a mycircle://join/… link. */
export function inviteCodeFromInput(raw: string) {
  const text = String(raw || '').trim();
  if (!text) return '';
  const match = text.match(/join\/([^/?#\s]+)/i);
  if (match?.[1]) {
    try {
      return decodeURIComponent(match[1]).trim();
    } catch {
      return match[1].trim();
    }
  }
  return text;
}

/** Live phrase + countdown (30s bucket). Registers on server when API is on. */
export async function getMyRunningPhrase() {
  if (apiEnabled) {
    const token = await getApiToken();
    if (token) {
      const res = await api.phraseMine(token);
      if (res.ok && res.phrase) {
        return {
          phrase: res.phrase,
          secondsLeft: res.secondsLeft ?? secondsLeft(),
          pending: (res.pending || []) as import('@/lib/phraseConnect').PhrasePending[],
        };
      }
    }
  }
  const id = await getIdentityId();
  const live = await claimLiveWord(id);
  return { phrase: live.word, secondsLeft: live.secondsLeft, pending: [] as import('@/lib/phraseConnect').PhrasePending[] };
}

type PhraseRetryState = { bucket: number; retriesUsed: number };

async function loadPhraseRetry(): Promise<PhraseRetryState | null> {
  try {
    const raw = await AsyncStorage.getItem(PHRASE_RETRY_KEY);
    return raw ? (JSON.parse(raw) as PhraseRetryState) : null;
  } catch {
    return null;
  }
}

async function savePhraseRetry(state: PhraseRetryState) {
  await AsyncStorage.setItem(PHRASE_RETRY_KEY, JSON.stringify(state));
}

/** Fixed sandbox peer phrase for single-device testing (swap for live peer claim later). */
export const SANDBOX_PEER_PHRASE = 'amber harbor';

/**
 * Validate their running phrase.
 * Allows one typo retry within the current 30s bucket before expiry.
 */
export async function attemptPhraseMatch(
  theirPhrase: string
): Promise<
  | { ok: true; peerLabel: string }
  | { ok: false; error: string; retriesLeft: number; expired?: boolean }
> {
  const left = secondsLeft();
  if (left <= 0) {
    return { ok: false, error: 'Phrase expired. Wait for a new phrase.', retriesLeft: 0, expired: true };
  }

  const mine = await getMyRunningPhrase();
  const typed = normalizeWord(theirPhrase);
  const retriesLeftNow = async () => {
    const bucket = Math.floor(Date.now() / 30000);
    const retry = await loadPhraseRetry();
    if (!retry || retry.bucket !== bucket) return 1;
    return retry.retriesUsed >= 1 ? 0 : 1;
  };

  if (!typed || !typed.includes(' ')) {
    return { ok: false, error: 'Enter their two-word phrase.', retriesLeft: await retriesLeftNow() };
  }
  if (typed === normalizeWord(mine.phrase)) {
    return { ok: false, error: 'That’s your phrase. Type theirs.', retriesLeft: await retriesLeftNow() };
  }

  const bucket = Math.floor(Date.now() / 30000);
  let retry = await loadPhraseRetry();
  if (!retry || retry.bucket !== bucket) {
    retry = { bucket, retriesUsed: 0 };
    await savePhraseRetry(retry);
  }

  if (typed === normalizeWord(SANDBOX_PEER_PHRASE)) {
    await savePhraseRetry({ bucket, retriesUsed: 0 });
    return { ok: true, peerLabel: 'Sandbox peer' };
  }

  if (retry.retriesUsed >= 1) {
    return {
      ok: false,
      error: 'Wrong phrase. Wait for a new one and try again.',
      retriesLeft: 0,
    };
  }

  await savePhraseRetry({ bucket, retriesUsed: retry.retriesUsed + 1 });
  return {
    ok: false,
    error: 'Incorrect phrase. One typo retry left before this phrase expires.',
    retriesLeft: 0,
  };
}

/** Tiny deterministic “QR” matrix for display (not a standards QR — visual sandbox). */
export function tokenMatrix(token: string, size = 21): boolean[][] {
  const cells: boolean[][] = [];
  let h = 2166136261;
  for (let i = 0; i < token.length; i++) {
    h ^= token.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  for (let y = 0; y < size; y++) {
    const row: boolean[] = [];
    for (let x = 0; x < size; x++) {
      const finder =
        (x < 3 && y < 3) ||
        (x >= size - 3 && y < 3) ||
        (x < 3 && y >= size - 3);
      if (finder) {
        row.push(true);
        continue;
      }
      const bit = (h ^ Math.imul(x + 1, 374761393) ^ Math.imul(y + 1, 668265263)) >>> 0;
      row.push((bit + x * 17 + y * 31) % 3 !== 0);
    }
    cells.push(row);
  }
  return cells;
}
