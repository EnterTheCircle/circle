/**
 * Cross-device Circle proof: running phrase + one-time invite tokens (link/QR).
 * Mutual Known auto-promotes to Circle on the second Known add.
 * Phrase / QR / link remain the path when only one side has saved the other.
 * If a pair is already mutual Known and not yet Circle, one-sided proof still finishes.
 */
import { randomBytes } from 'crypto';
import { newId } from './auth.js';
import { query } from './db.js';
import { areConnected, areMutualKnown, insertNotification, linkUsers } from './people.js';

const INVITE_CONFIRM_MS = 2 * 60 * 60 * 1000;

const ADJ = [
  'amber', 'brisk', 'calm', 'dawn', 'ember', 'flint', 'glow', 'haze', 'ivory', 'jade',
  'keen', 'lunar', 'mist', 'north', 'opal', 'pearl', 'quiet', 'rapid', 'solar', 'tide',
  'umbra', 'vivid', 'wild', 'young', 'azure', 'bold', 'clear', 'drift', 'equal', 'fair',
  'gentle', 'honest', 'inland', 'joyful', 'kind', 'lucid', 'maple', 'noble', 'open', 'prime',
  'quartz', 'royal', 'still', 'true', 'urban', 'velvet', 'warm', 'yellow', 'cedar', 'delta',
];

const NOUN = [
  'harbor', 'orbit', 'meadow', 'river', 'summit', 'lantern', 'bridge', 'garden', 'island', 'forest',
  'canyon', 'harbor', 'prairie', 'comet', 'anchor', 'beacon', 'circle', 'dawn', 'eagle', 'field',
  'grove', 'horizon', 'inlet', 'jasper', 'key', 'lake', 'maple', 'needle', 'oak', 'path',
  'quartz', 'ridge', 'shore', 'trail', 'valley', 'willow', 'yard', 'atlas', 'brook', 'cliff',
  'dune', 'ember', 'fern', 'gate', 'hill', 'iris', 'jetty', 'kite', 'ledge', 'moss',
];

const PHRASE_WINDOW_MS = 2 * 60 * 60 * 1000;

export function normalizeWord(word) {
  return String(word || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

function hash(input) {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function pair(n) {
  const a = ADJ[n % ADJ.length];
  let b = NOUN[Math.floor(n / ADJ.length) % NOUN.length];
  if (b === a) b = NOUN[(NOUN.indexOf(b) + 3) % NOUN.length];
  return `${a} ${b}`;
}

export function bucketOf(now = Date.now()) {
  return Math.floor(now / 30000);
}

export function secondsLeft(now = Date.now()) {
  return 30 - Math.floor((now % 30000) / 1000);
}

export async function ensureConnectTables() {
  await query(`
    CREATE TABLE IF NOT EXISTS phrase_claims (
      bucket INT NOT NULL,
      phrase TEXT NOT NULL,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      user_name TEXT NOT NULL DEFAULT '',
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      PRIMARY KEY (bucket, phrase)
    );
    CREATE INDEX IF NOT EXISTS phrase_claims_user_idx ON phrase_claims(user_id, bucket DESC);

    CREATE TABLE IF NOT EXISTS phrase_pending (
      id TEXT PRIMARY KEY,
      activator_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      activator_name TEXT NOT NULL DEFAULT '',
      activator_phrase TEXT NOT NULL,
      peer_id TEXT REFERENCES users(id) ON DELETE SET NULL,
      peer_phrase TEXT NOT NULL,
      peer_name TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'pending',
      activated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      expires_at TIMESTAMPTZ NOT NULL
    );
    CREATE INDEX IF NOT EXISTS phrase_pending_activator_idx ON phrase_pending(activator_id, status);
    CREATE INDEX IF NOT EXISTS phrase_pending_peer_phrase_idx ON phrase_pending(peer_phrase, status);
    CREATE INDEX IF NOT EXISTS phrase_pending_activator_phrase_idx ON phrase_pending(activator_phrase, status);

    CREATE TABLE IF NOT EXISTS invite_tokens (
      token TEXT PRIMARY KEY,
      owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      owner_name TEXT NOT NULL DEFAULT '',
      used BOOLEAN NOT NULL DEFAULT FALSE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      burned_at TIMESTAMPTZ,
      redeemed_by TEXT REFERENCES users(id) ON DELETE SET NULL
    );
    CREATE INDEX IF NOT EXISTS invite_tokens_owner_idx ON invite_tokens(owner_id, used);

    CREATE TABLE IF NOT EXISTS invite_pending (
      id TEXT PRIMARY KEY,
      token TEXT NOT NULL,
      owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      owner_name TEXT NOT NULL DEFAULT '',
      redeemer_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      redeemer_name TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'pending',
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      expires_at TIMESTAMPTZ NOT NULL
    );
    CREATE INDEX IF NOT EXISTS invite_pending_owner_idx ON invite_pending(owner_id, status);
    CREATE INDEX IF NOT EXISTS invite_pending_redeemer_idx ON invite_pending(redeemer_id, status);
  `);
}

/** Register the caller's live phrase for the current 30s bucket (and keep prior bucket). */
export async function registerLivePhrase(user) {
  const now = Date.now();
  const bucket = bucketOf(now);
  let word = '';
  for (let salt = 0; salt < 48; salt++) {
    const candidate =
      salt < 40
        ? pair(hash(`${user.id}:live:${bucket}:${salt}`))
        : pair(hash(`${user.id}:live:${bucket}:fb:${salt}:${user.id}`));
    const { rows } = await query(
      `INSERT INTO phrase_claims (bucket, phrase, user_id, user_name)
       VALUES ($1,$2,$3,$4)
       ON CONFLICT (bucket, phrase) DO UPDATE SET
         user_name = EXCLUDED.user_name,
         created_at = NOW()
       WHERE phrase_claims.user_id = EXCLUDED.user_id
       RETURNING phrase, user_id`,
      [bucket, candidate, user.id, user.name || 'Member']
    );
    // Own row updated/inserted, or conflict belonged to someone else (no RETURNING).
    if (rows[0]?.user_id === user.id) {
      word = rows[0].phrase;
      break;
    }
  }
  if (!word) {
    // Last resort unique-ish claim — still never overwrite another user.
    word = pair(hash(`${user.id}:live:${bucket}:last:${randomBytes(4).toString('hex')}`));
    await query(
      `INSERT INTO phrase_claims (bucket, phrase, user_id, user_name)
       VALUES ($1,$2,$3,$4)
       ON CONFLICT (bucket, phrase) DO NOTHING`,
      [bucket, word, user.id, user.name || 'Member']
    );
  }

  // Drop claims older than 2 buckets
  await query(`DELETE FROM phrase_claims WHERE bucket < $1`, [bucket - 2]);

  return { phrase: word, secondsLeft: secondsLeft(now), bucket };
}

async function findPhraseOwner(phrase) {
  const normalized = normalizeWord(phrase);
  if (!normalized.includes(' ')) return null;
  const bucket = bucketOf();
  const { rows } = await query(
    `SELECT user_id, user_name, bucket, phrase
     FROM phrase_claims
     WHERE phrase = $1 AND bucket >= $2
     ORDER BY bucket DESC
     LIMIT 1`,
    [normalized, bucket - 1]
  );
  return rows[0] || null;
}

export async function activatePhrase({ user, theirPhrase, myName }) {
  const their = normalizeWord(theirPhrase);
  if (!their.includes(' ')) {
    return { ok: false, status: 400, error: 'Enter their two-word phrase.' };
  }
  // Freeze the words this user's screen is showing. Never trust a client-sent phrase:
  // older builds sent a device-local word the other person never saw.
  const mine = (await registerLivePhrase(user)).phrase;
  if (their === normalizeWord(mine)) {
    return { ok: false, status: 400, error: 'That’s your phrase. Type theirs.' };
  }

  const peer = await findPhraseOwner(their);
  if (!peer) {
    return {
      ok: false,
      status: 404,
      error: 'No one is showing that phrase right now. Ask them to open Running phrase.',
    };
  }
  if (peer.user_id === user.id) {
    return { ok: false, status: 400, error: 'That’s your phrase. Type theirs.' };
  }

  const peerLabel = peer.user_name || 'Peer';
  // Already Circle — don't open a second pending window (Known rows are cleared on link).
  if (await areConnected(user.id, peer.user_id)) {
    return {
      ok: true,
      connected: true,
      mutualKnown: false,
      alreadyConnected: true,
      peer: { id: peer.user_id, name: peerLabel },
      pending: null,
    };
  }

  // Both already soft-added each other → one phrase entry completes Circle.
  if (await areMutualKnown(user.id, peer.user_id)) {
    await linkUsers(user.id, peer.user_id);
    const myLabel = myName || user.name || 'Member';
    await insertNotification({
      userId: peer.user_id,
      title: 'You’re connected',
      body: `${myLabel} is now in your Circle.`,
      personId: user.id,
      action: 'connect',
    });
    await insertNotification({
      userId: user.id,
      title: 'You’re connected',
      body: `${peerLabel} is now in your Circle.`,
      personId: peer.user_id,
      action: 'connect',
    });
    return {
      ok: true,
      connected: true,
      mutualKnown: true,
      peer: { id: peer.user_id, name: peerLabel },
      pending: null,
    };
  }

  // Idempotent: reuse open pending with same pair
  const existing = await query(
    `SELECT * FROM phrase_pending
     WHERE activator_id = $1 AND peer_id = $2 AND status = 'pending' AND expires_at > NOW()
     ORDER BY activated_at DESC LIMIT 1`,
    [user.id, peer.user_id]
  );
  if (existing.rows[0]) {
    return { ok: true, pending: rowToPending(existing.rows[0], user.id) };
  }

  const id = newId('ph');
  const expires = new Date(Date.now() + PHRASE_WINDOW_MS);
  await query(
    `INSERT INTO phrase_pending
      (id, activator_id, activator_name, activator_phrase, peer_id, peer_phrase, peer_name, status, expires_at)
     VALUES ($1,$2,$3,$4,$5,$6,$7,'pending',$8)`,
    [
      id,
      user.id,
      myName || user.name || 'Someone',
      normalizeWord(mine),
      peer.user_id,
      their,
      peer.user_name || 'Peer',
      expires.toISOString(),
    ]
  );
  const { rows } = await query(`SELECT * FROM phrase_pending WHERE id = $1`, [id]);
  return { ok: true, pending: rowToPending(rows[0], user.id) };
}

export async function confirmPhrase({ user, theirPhrase, myName }) {
  const typed = normalizeWord(theirPhrase);
  if (!typed.includes(' ')) {
    return { ok: false, status: 400, error: 'Enter their two-word phrase.' };
  }

  const mine = await registerLivePhrase(user);
  if (typed === normalizeWord(mine.phrase)) {
    return { ok: false, status: 400, error: 'That’s your phrase. Type theirs.' };
  }

  // Completing: I must be the named peer (never match peer_id IS NULL — hijack risk).
  const { rows } = await query(
    `SELECT * FROM phrase_pending
     WHERE status = 'pending' AND expires_at > NOW()
       AND activator_phrase = $1
       AND peer_id = $2
     ORDER BY activated_at DESC
     LIMIT 1`,
    [typed, user.id]
  );

  let hit = rows[0];
  if (!hit) {
    // People read out whatever is on screen now, which may have rotated since they started.
    // Accept the activator's current live words too, still scoped to me as the named peer.
    const owner = await findPhraseOwner(typed);
    if (owner && owner.user_id !== user.id) {
      const { rows: live } = await query(
        `SELECT * FROM phrase_pending
         WHERE status = 'pending' AND expires_at > NOW()
           AND activator_id = $1
           AND peer_id = $2
         ORDER BY activated_at DESC
         LIMIT 1`,
        [owner.user_id, user.id]
      );
      hit = live[0];
    }
  }
  if (!hit) {
    return {
      ok: false,
      status: 404,
      error: 'No open connection for that phrase. Ask them to enter yours first, or check spelling.',
    };
  }
  if (hit.activator_id === user.id) {
    return {
      ok: false,
      status: 400,
      error: 'Waiting on them to enter your phrase.',
    };
  }

  const { rows: claimed } = await query(
    `UPDATE phrase_pending
     SET status = 'connected', peer_id = $2, peer_name = $3
     WHERE id = $1 AND status = 'pending' AND expires_at > NOW()
     RETURNING *`,
    [hit.id, user.id, myName || user.name || 'Member']
  );
  if (!claimed[0]) {
    return {
      ok: false,
      status: 410,
      error: 'That connection already finished or expired.',
    };
  }
  await linkUsers(hit.activator_id, user.id);
  // Both may have typed at once; close the twin window so no phone keeps "Waiting on…".
  await query(
    `UPDATE phrase_pending SET status = 'connected'
     WHERE status = 'pending' AND id <> $1
       AND ((activator_id = $2 AND peer_id = $3) OR (activator_id = $3 AND peer_id = $2))`,
    [hit.id, hit.activator_id, user.id]
  );
  const myLabel = myName || user.name || 'Member';
  await insertNotification({
    userId: hit.activator_id,
    title: 'You’re connected',
    body: `${myLabel} is now in your Circle.`,
    personId: user.id,
    action: 'connect',
  });
  await insertNotification({
    userId: user.id,
    title: 'You’re connected',
    body: `${hit.activator_name || 'Someone'} is now in your Circle.`,
    personId: hit.activator_id,
    action: 'connect',
  });

  const { rows: next } = await query(`SELECT * FROM phrase_pending WHERE id = $1`, [hit.id]);
  return {
    ok: true,
    pending: rowToPending(next[0]),
    peer: { id: hit.activator_id, name: hit.activator_name },
  };
}

/**
 * Pending payload for a viewer.
 * The peer who must type the frozen phrase never receives it — they hear it in person.
 */
function rowToPending(r, viewerId) {
  if (!r) return null;
  const isPeer = viewerId && r.peer_id === viewerId && r.activator_id !== viewerId;
  return {
    id: r.id,
    activatorId: r.activator_id,
    activatorName: r.activator_name,
    activatorPhrase: isPeer ? undefined : r.activator_phrase,
    peerId: r.peer_id || undefined,
    peerPhrase: isPeer ? undefined : r.peer_phrase,
    peerName: r.peer_name || undefined,
    activatedAt: new Date(r.activated_at).getTime(),
    expiresAt: new Date(r.expires_at).getTime(),
    status: r.status,
    role: isPeer ? 'peer' : r.activator_id === viewerId ? 'activator' : undefined,
  };
}

export async function listPendingForUser(userId) {
  const { rows } = await query(
    `SELECT * FROM phrase_pending
     WHERE expires_at > NOW()
       AND (activator_id = $1 OR peer_id = $1)
       AND (
         status = 'pending'
         OR (status = 'connected' AND activated_at > NOW() - INTERVAL '2 hours')
       )
     ORDER BY activated_at DESC`,
    [userId]
  );
  return rows.map((r) => rowToPending(r, userId));
}

function randomInviteToken() {
  const hex = randomBytes(8).toString('hex');
  return `c-${hex.slice(0, 6)}-${hex.slice(6, 10)}`;
}

export async function mintInviteToken(user) {
  // Burn previous unused token for this owner (one active at a time).
  await query(
    `UPDATE invite_tokens SET used = TRUE, burned_at = NOW()
     WHERE owner_id = $1 AND used = FALSE`,
    [user.id]
  );
  const token = randomInviteToken();
  await query(
    `INSERT INTO invite_tokens (token, owner_id, owner_name) VALUES ($1,$2,$3)`,
    [token, user.id, user.name || 'Member']
  );
  return { token, createdAt: Date.now(), used: false };
}

export async function getActiveInviteToken(user) {
  const { rows } = await query(
    `SELECT * FROM invite_tokens WHERE owner_id = $1 AND used = FALSE ORDER BY created_at DESC LIMIT 1`,
    [user.id]
  );
  if (rows[0]) {
    return {
      token: rows[0].token,
      createdAt: new Date(rows[0].created_at).getTime(),
      used: false,
    };
  }
  return mintInviteToken(user);
}

export async function consumeInviteToken({ user, token }) {
  const normalized = String(token || '').trim().toLowerCase();
  if (!/^c-[a-z0-9]+-[a-z0-9]+$/i.test(normalized)) {
    return { ok: false, status: 400, error: 'That invite isn’t valid.' };
  }
  const { rows } = await query(`SELECT * FROM invite_tokens WHERE LOWER(token) = $1 LIMIT 1`, [
    normalized,
  ]);
  const row = rows[0];
  if (!row) return { ok: false, status: 404, error: 'That invite isn’t valid.' };
  if (row.used) {
    return { ok: false, status: 410, error: 'This invite was already used. Ask them for a new one.' };
  }
  if (row.owner_id === user.id) {
    return { ok: false, status: 400, error: 'That’s your own invite.' };
  }

  const myLabel = user.name || 'Member';
  const ownerLabel = row.owner_name || 'Someone';

  // Atomic burn — only one redeemer wins if two people hit the same code.
  const { rows: burned } = await query(
    `UPDATE invite_tokens
     SET used = TRUE, burned_at = NOW(), redeemed_by = $2
     WHERE token = $1 AND used = FALSE
     RETURNING *`,
    [row.token, user.id]
  );
  if (!burned[0]) {
    return { ok: false, status: 410, error: 'This invite was already used. Ask them for a new one.' };
  }

  // Already Circle — don't spawn a confirm ask (Known cleared on link).
  if (await areConnected(user.id, row.owner_id)) {
    return {
      ok: true,
      status: 'connected',
      mutualKnown: false,
      alreadyConnected: true,
      peer: { id: row.owner_id, name: ownerLabel },
      method: 'invite',
    };
  }

  const mutual = await areMutualKnown(user.id, row.owner_id);

  // Both soft-added each other → one scan / link open completes Circle.
  if (mutual) {
    await linkUsers(row.owner_id, user.id);
    await insertNotification({
      userId: row.owner_id,
      title: 'You’re connected',
      body: `${myLabel} is now in your Circle.`,
      personId: user.id,
      action: 'connect',
    });
    await insertNotification({
      userId: user.id,
      title: 'You’re connected',
      body: `${ownerLabel} is now in your Circle.`,
      personId: row.owner_id,
      action: 'connect',
    });
    return {
      ok: true,
      status: 'connected',
      mutualKnown: true,
      peer: { id: row.owner_id, name: ownerLabel },
      method: 'invite',
    };
  }

  // Not mutual Known → owner must confirm (two-sided).
  const existing = await query(
    `SELECT * FROM invite_pending
     WHERE owner_id = $1 AND redeemer_id = $2 AND status = 'pending' AND expires_at > NOW()
     ORDER BY created_at DESC LIMIT 1`,
    [row.owner_id, user.id]
  );
  if (existing.rows[0]) {
    return {
      ok: true,
      status: 'pending_confirm',
      mutualKnown: false,
      pendingId: existing.rows[0].id,
      peer: { id: row.owner_id, name: ownerLabel },
      method: 'invite',
    };
  }

  const id = newId('ip');
  const expires = new Date(Date.now() + INVITE_CONFIRM_MS);
  await query(
    `INSERT INTO invite_pending
      (id, token, owner_id, owner_name, redeemer_id, redeemer_name, status, expires_at)
     VALUES ($1,$2,$3,$4,$5,$6,'pending',$7)`,
    [id, row.token, row.owner_id, ownerLabel, user.id, myLabel, expires.toISOString()]
  );
  await insertNotification({
    userId: row.owner_id,
    title: 'Confirm Circle',
    body: `${myLabel} used your invite. Confirm to add them to Circle.`,
    personId: user.id,
    action: 'invite_confirm',
    askId: id,
  });
  return {
    ok: true,
    status: 'pending_confirm',
    mutualKnown: false,
    pendingId: id,
    peer: { id: row.owner_id, name: ownerLabel },
    method: 'invite',
  };
}

/** Owner accepts a non–mutual-Known invite redeem (second side). */
export async function confirmInvitePending({ user, pendingId }) {
  const id = String(pendingId || '').trim();
  if (!id) return { ok: false, status: 400, error: 'Missing invite.' };
  const { rows } = await query(`SELECT * FROM invite_pending WHERE id = $1 LIMIT 1`, [id]);
  const row = rows[0];
  if (!row) return { ok: false, status: 404, error: 'That invite request expired.' };
  if (row.owner_id !== user.id) {
    return { ok: false, status: 403, error: 'Only the invite owner can confirm.' };
  }
  if (row.status !== 'pending' || new Date(row.expires_at).getTime() < Date.now()) {
    return { ok: false, status: 410, error: 'That invite request expired.' };
  }

  const { rows: claimed } = await query(
    `UPDATE invite_pending SET status = 'connected'
     WHERE id = $1 AND status = 'pending' AND expires_at > NOW()
     RETURNING *`,
    [id]
  );
  if (!claimed[0]) {
    return { ok: false, status: 410, error: 'That invite request expired.' };
  }
  await linkUsers(row.owner_id, row.redeemer_id);
  const ownerLabel = user.name || row.owner_name || 'Member';
  await insertNotification({
    userId: row.redeemer_id,
    title: 'You’re connected',
    body: `${ownerLabel} confirmed. You’re in their Circle.`,
    personId: row.owner_id,
    action: 'connect',
  });
  await insertNotification({
    userId: row.owner_id,
    title: 'You’re connected',
    body: `${row.redeemer_name || 'Someone'} is now in your Circle.`,
    personId: row.redeemer_id,
    action: 'connect',
  });
  return {
    ok: true,
    status: 'connected',
    peer: { id: row.redeemer_id, name: row.redeemer_name || 'Peer' },
    method: 'invite',
  };
}

export async function listInvitePendingForOwner(userId) {
  const { rows } = await query(
    `SELECT id, redeemer_id AS "redeemerId", redeemer_name AS "redeemerName",
            created_at AS "createdAt", expires_at AS "expiresAt"
     FROM invite_pending
     WHERE owner_id = $1 AND status = 'pending' AND expires_at > NOW()
     ORDER BY created_at DESC`,
    [userId]
  );
  return rows;
}
