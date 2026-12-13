/**
 * Cross-device Circle proof: running phrase + one-time invite tokens (link/QR).
 */
import { newId } from './auth.js';
import { query } from './db.js';
import { linkUsers } from './people.js';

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
  `);
}

/** Register the caller's live phrase for the current 30s bucket (and keep prior bucket). */
export async function registerLivePhrase(user) {
  const now = Date.now();
  const bucket = bucketOf(now);
  let word = '';
  for (let salt = 0; salt < 40; salt++) {
    const candidate = pair(hash(`${user.id}:live:${bucket}:${salt}`));
    const existing = await query(
      `SELECT user_id FROM phrase_claims WHERE bucket = $1 AND phrase = $2 LIMIT 1`,
      [bucket, candidate]
    );
    if (!existing.rows.length || existing.rows[0].user_id === user.id) {
      word = candidate;
      break;
    }
  }
  if (!word) word = pair(hash(`${user.id}:live:${bucket}:fallback`));

  await query(
    `INSERT INTO phrase_claims (bucket, phrase, user_id, user_name)
     VALUES ($1,$2,$3,$4)
     ON CONFLICT (bucket, phrase) DO UPDATE SET
       user_id = EXCLUDED.user_id,
       user_name = EXCLUDED.user_name,
       created_at = NOW()`,
    [bucket, word, user.id, user.name || 'Member']
  );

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

export async function activatePhrase({ user, theirPhrase, myPhrase, myName }) {
  const their = normalizeWord(theirPhrase);
  const mine = normalizeWord(myPhrase) || (await registerLivePhrase(user)).phrase;
  if (!their.includes(' ')) {
    return { ok: false, status: 400, error: 'Enter their two-word phrase.' };
  }
  if (their === normalizeWord(mine)) {
    return { ok: false, status: 400, error: 'That’s your phrase. Type theirs.' };
  }

  // Ensure our phrase is registered so they can confirm later.
  await registerLivePhrase(user);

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

  // Idempotent: reuse open pending with same pair
  const existing = await query(
    `SELECT * FROM phrase_pending
     WHERE activator_id = $1 AND peer_id = $2 AND status = 'pending' AND expires_at > NOW()
     ORDER BY activated_at DESC LIMIT 1`,
    [user.id, peer.user_id]
  );
  if (existing.rows[0]) {
    return { ok: true, pending: rowToPending(existing.rows[0]) };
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
  return { ok: true, pending: rowToPending(rows[0]) };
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

  // Completing: I type activator's frozen phrase (I'm the peer).
  let { rows } = await query(
    `SELECT * FROM phrase_pending
     WHERE status = 'pending' AND expires_at > NOW()
       AND activator_phrase = $1
       AND (peer_id IS NULL OR peer_id = $2)
     ORDER BY activated_at DESC
     LIMIT 1`,
    [typed, user.id]
  );

  // Or: they activated with my live phrase; I confirm by typing their activator phrase —
  // already covered above. Also allow match where peer_phrase is my current/prior claim.
  if (!rows[0]) {
    const alt = await query(
      `SELECT * FROM phrase_pending
       WHERE status = 'pending' AND expires_at > NOW()
         AND peer_id = $1 AND activator_phrase = $2
       ORDER BY activated_at DESC LIMIT 1`,
      [user.id, typed]
    );
    rows = alt.rows;
  }

  const hit = rows[0];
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
      error: 'You’re waiting on them — they need to enter your phrase.',
    };
  }

  await query(
    `UPDATE phrase_pending
     SET status = 'connected', peer_id = $2, peer_name = $3
     WHERE id = $1`,
    [hit.id, user.id, myName || user.name || 'Member']
  );
  await linkUsers(hit.activator_id, user.id);

  const { rows: next } = await query(`SELECT * FROM phrase_pending WHERE id = $1`, [hit.id]);
  return {
    ok: true,
    pending: rowToPending(next[0]),
    peer: { id: hit.activator_id, name: hit.activator_name },
  };
}

function rowToPending(r) {
  if (!r) return null;
  return {
    id: r.id,
    activatorId: r.activator_id,
    activatorName: r.activator_name,
    activatorPhrase: r.activator_phrase,
    peerId: r.peer_id || undefined,
    peerPhrase: r.peer_phrase,
    peerName: r.peer_name || undefined,
    activatedAt: new Date(r.activated_at).getTime(),
    expiresAt: new Date(r.expires_at).getTime(),
    status: r.status,
  };
}

export async function listPendingForUser(userId) {
  const { rows } = await query(
    `SELECT * FROM phrase_pending
     WHERE status = 'pending' AND expires_at > NOW()
       AND (activator_id = $1 OR peer_id = $1)
     ORDER BY activated_at DESC`,
    [userId]
  );
  return rows.map(rowToPending);
}

function randomInviteToken() {
  const a = Math.random().toString(36).slice(2, 8);
  const b = Math.random().toString(36).slice(2, 6);
  return `c-${a}-${b}`;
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
    return { ok: false, status: 410, error: 'This invite already burned. Ask them to regenerate.' };
  }
  if (row.owner_id === user.id) {
    return { ok: false, status: 400, error: 'That’s your own invite.' };
  }

  await query(
    `UPDATE invite_tokens SET used = TRUE, burned_at = NOW(), redeemed_by = $2 WHERE token = $1`,
    [row.token, user.id]
  );
  await linkUsers(row.owner_id, user.id);
  return {
    ok: true,
    peer: { id: row.owner_id, name: row.owner_name || 'Invite peer' },
    method: 'invite',
  };
}
