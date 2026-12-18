/**
 * Phrase connect with asymmetric activation window.
 *
 * Person A enters Person B's live phrase → A is activated immediately.
 * Person B then has WINDOW_MS to enter A's phrase (frozen at activation).
 * Connection completes only if B confirms within the window.
 */

import AsyncStorage from '@react-native-async-storage/async-storage';
import { claimLiveWord, getIdentityId, normalizeWord } from '@/lib/identityCode';
import { api, apiEnabled } from '@/lib/api';
import { getApiToken } from '@/lib/circleAuth';

const PENDING_KEY = 'circle.phrase.pending.v2';
/** 2-hour window for the second person to enter the activator's phrase. */
export const PHRASE_WINDOW_MS = 2 * 60 * 60 * 1000;

export type PhrasePending = {
  id: string;
  /** Who activated (entered the other's live phrase). */
  activatorId: string;
  activatorName: string;
  /** Activator's phrase frozen at activation — peer must type this. Omitted for the peer. */
  activatorPhrase?: string;
  /** Viewer role when returned from the API. */
  role?: 'activator' | 'peer';
  /** Peer who was matched (owner of the live phrase that was entered). */
  peerId?: string;
  /** Peer live phrase that was entered to start the window. */
  peerPhrase: string;
  peerName?: string;
  activatedAt: number;
  expiresAt: number;
  status: 'pending' | 'connected' | 'expired';
};

async function loadAll(): Promise<PhrasePending[]> {
  try {
    const raw = await AsyncStorage.getItem(PENDING_KEY);
    const list = raw ? (JSON.parse(raw) as PhrasePending[]) : [];
    const now = Date.now();
    return list.map((p) =>
      p.status === 'pending' && p.expiresAt < now ? { ...p, status: 'expired' as const } : p
    );
  } catch {
    return [];
  }
}

async function saveAll(list: PhrasePending[]) {
  await AsyncStorage.setItem(PENDING_KEY, JSON.stringify(list.slice(0, 60)));
}

/**
 * A enters B's live phrase → activate on A's side; B has 2h to enter A's frozen phrase.
 */
export async function activateWithPeerPhrase(opts: {
  theirPhrase: string;
  myName: string;
}): Promise<
  | { ok: true; pending: PhrasePending; myPhrase: string; connected?: false }
  | {
      ok: true;
      pending: PhrasePending;
      myPhrase: string;
      connected: true;
      peer: { id: string; name: string };
      alreadyConnected?: boolean;
    }
  | { ok: false; error: string }
> {
  const their = normalizeWord(opts.theirPhrase);
  if (!their || !their.includes(' ')) {
    return { ok: false, error: 'Enter their two-word phrase.' };
  }

  const myId = await getIdentityId();

  if (apiEnabled) {
    const token = await getApiToken();
    if (!token) return { ok: false, error: 'Sign in to use running phrase.' };
    // The server freezes the live words on this screen; it also rejects typing your own.
    const res = await api.phraseActivate({ theirPhrase: their, myName: opts.myName }, token);
    if (!res.ok) return { ok: false, error: res.error || 'Could not start phrase connect.' };
    const frozen = res.pending
      ? normalizeWord(String((res.pending as PhrasePending).activatorPhrase || ''))
      : '';
    const mine = frozen;
    // Mutual Known shortcut — server already linked.
    if (res.connected && res.peer) {
      return {
        ok: true,
        pending: {
          id: `ph-mutual-${res.peer.id}`,
          activatorId: myId,
          activatorName: opts.myName.trim() || 'Someone',
          activatorPhrase: mine,
          peerId: res.peer.id,
          peerPhrase: their,
          peerName: res.peer.name,
          activatedAt: Date.now(),
          expiresAt: Date.now(),
          status: 'connected',
        },
        myPhrase: mine,
        connected: true as const,
        peer: res.peer,
        alreadyConnected: !!res.alreadyConnected,
      };
    }
    const pending = res.pending as PhrasePending;
    if (!pending) return { ok: false, error: 'Could not start phrase connect.' };
    const all = await loadAll();
    await saveAll([pending, ...all.filter((p) => p.id !== pending.id)]);
    return { ok: true, pending, myPhrase: mine };
  }

  const live = await claimLiveWord(myId);
  const mine = normalizeWord(live.word);
  if (their === mine) {
    return { ok: false, error: 'That’s your phrase. Type theirs.' };
  }

  // Local / sandbox: record pending keyed so peer can confirm with activatorPhrase.
  const pending: PhrasePending = {
    id: `ph-${Date.now().toString(36)}`,
    activatorId: myId,
    activatorName: opts.myName.trim() || 'Someone',
    activatorPhrase: mine,
    peerPhrase: their,
    activatedAt: Date.now(),
    expiresAt: Date.now() + PHRASE_WINDOW_MS,
    status: 'pending',
  };
  const all = await loadAll();
  await saveAll([pending, ...all]);
  return { ok: true, pending, myPhrase: mine };
}

/**
 * B enters A's frozen phrase (or any pending activator phrase matching what they type).
 * Also accepts: B enters a phrase that matches a pending peerPhrase they were activated against —
 * wait, B should enter A's phrase. So look for pending where activatorPhrase === typed
 * OR where peerPhrase was B's and activatorPhrase matches typed.
 */
export async function confirmWithActivatorPhrase(opts: {
  theirPhrase: string;
  myName: string;
}): Promise<
  | { ok: true; peerName: string; peerId?: string; pending: PhrasePending }
  | { ok: false; error: string; retriesHint?: string }
> {
  const typed = normalizeWord(opts.theirPhrase);
  if (!typed || !typed.includes(' ')) {
    return { ok: false, error: 'Enter their two-word phrase.' };
  }

  const myId = await getIdentityId();
  if (!apiEnabled) {
    const live = await claimLiveWord(myId);
    if (typed === normalizeWord(live.word)) {
      return { ok: false, error: 'That’s your phrase. Type theirs.' };
    }
  }

  if (apiEnabled) {
    const token = await getApiToken();
    if (!token) return { ok: false, error: 'Sign in to use running phrase.' };
    const res = await api.phraseConfirm({ theirPhrase: typed, myName: opts.myName }, token);
    if (!res.ok) return { ok: false, error: res.error || 'Could not confirm phrase.' };
    const pending = res.pending as PhrasePending;
    const all = await loadAll();
    await saveAll(
      all.map((p) => (p.id === pending.id ? { ...pending, status: 'connected' } : p))
    );
    return {
      ok: true,
      peerName: res.peer?.name || pending.activatorName,
      peerId: res.peer?.id,
      pending: { ...pending, status: 'connected' },
    };
  }

  const all = await loadAll();
  const now = Date.now();

  // Match: someone activated using my current OR recent phrase, and typed is their frozen phrase.
  // Or: pending where activatorPhrase === typed (I'm completing their activation).
  const hit = all.find(
    (p) =>
      p.status === 'pending' &&
      p.expiresAt >= now &&
      p.activatorId !== myId &&
      !!p.activatorPhrase && normalizeWord(p.activatorPhrase) === typed
  );

  if (!hit) {
    // Maybe I'm activating instead (first mover) — caller should try activate.
    return {
      ok: false,
      error: 'No open connection for that phrase. Ask them to enter yours first, or check the spelling.',
    };
  }

  const next = all.map((p) =>
    p.id === hit.id ? { ...p, status: 'connected' as const } : p
  );
  await saveAll(next);
  return { ok: true, peerName: hit.activatorName, pending: { ...hit, status: 'connected' } };
}

/** Unified entry: try confirm first (complete window), else activate (start window). */
export async function submitPeerPhrase(opts: {
  theirPhrase: string;
  myName: string;
}): Promise<
  | { ok: true; mode: 'activated'; myPhrase: string; expiresAt: number }
  | { ok: true; mode: 'connected'; peerName: string; peerId?: string; alreadyConnected?: boolean }
  | { ok: false; error: string }
> {
  const confirm = await confirmWithActivatorPhrase(opts);
  if (confirm.ok) {
    return {
      ok: true,
      mode: 'connected',
      peerName: confirm.peerName,
      peerId: confirm.peerId,
    };
  }

  // If confirm failed because nothing is open, try activate (first mover).
  const activate = await activateWithPeerPhrase(opts);
  if (!activate.ok) {
    return { ok: false, error: activate.error || confirm.error };
  }
  if (activate.connected && activate.peer) {
    return {
      ok: true,
      mode: 'connected',
      peerName: activate.peer.name,
      peerId: activate.peer.id,
      alreadyConnected: activate.alreadyConnected,
    };
  }
  return {
    ok: true,
    mode: 'activated',
    myPhrase: activate.myPhrase,
    expiresAt: activate.pending.expiresAt,
  };
}

export async function listMyPendingActivations() {
  const myId = await getIdentityId();
  const all = await loadAll();
  const now = Date.now();
  return all.filter(
    (p) => p.activatorId === myId && p.status === 'pending' && p.expiresAt >= now
  );
}
