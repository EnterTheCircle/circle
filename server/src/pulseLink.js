/**
 * Stranger Pulse links. Off by default.
 * Each link lets 1–5 unique people Pulse the owner (owner picks when generating).
 * Repeat messages from the same person do not burn another seat. When full, the
 * link retires until the owner generates a new one.
 * Topic gates still run on every send.
 */
import { randomBytes } from 'crypto';
import { newId } from './auth.js';
import { query } from './db.js';
import { insertNotification, parsePrivacy, unlinkUsers } from './people.js';

export const PULSE_LINK_LIMIT = 5;
export const PULSE_LINK_MIN = 1;
export const PULSE_LINK_RESET_ERROR = 'That Pulse link is full. Ask them for a new one.';

export function clampSeatLimit(raw) {
  const n = Math.round(Number(raw));
  if (!Number.isFinite(n)) return PULSE_LINK_LIMIT;
  return Math.min(PULSE_LINK_LIMIT, Math.max(PULSE_LINK_MIN, n));
}

function seatLimitOf(link) {
  return clampSeatLimit(link?.seat_limit ?? PULSE_LINK_LIMIT);
}

export async function ensurePulseLinkTables() {
  await query(`
    CREATE TABLE IF NOT EXISTS pulse_share_links (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      token TEXT NOT NULL UNIQUE,
      pulse_count INT NOT NULL DEFAULT 0,
      active BOOLEAN NOT NULL DEFAULT TRUE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS pulse_share_links_user_idx
      ON pulse_share_links(user_id, active);
  `);
  await query(`
    CREATE TABLE IF NOT EXISTS pulse_link_senders (
      link_id TEXT NOT NULL REFERENCES pulse_share_links(id) ON DELETE CASCADE,
      sender_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      PRIMARY KEY (link_id, sender_id)
    );
  `);
  await query(`ALTER TABLE note_threads ADD COLUMN IF NOT EXISTS pulse_link_id TEXT`);
  await query(
    `ALTER TABLE pulse_share_links ADD COLUMN IF NOT EXISTS seat_limit INT NOT NULL DEFAULT 5`
  );
}

function mintToken() {
  return `pl-${randomBytes(5).toString('hex')}`;
}

async function privacyFor(userId) {
  const { rows } = await query(`SELECT privacy FROM profiles WHERE user_id = $1`, [userId]);
  return parsePrivacy(rows[0]?.privacy);
}

export async function pulseLinkEnabled(userId) {
  const privacy = await privacyFor(userId);
  return privacy.allowPulseLink === true;
}

async function activeLinkFor(userId) {
  const { rows } = await query(
    `SELECT * FROM pulse_share_links
     WHERE user_id = $1 AND active = TRUE
     ORDER BY created_at DESC
     LIMIT 1`,
    [userId]
  );
  return rows[0] || null;
}

export async function mintPulseLink(userId, seatLimit = PULSE_LINK_LIMIT) {
  const limit = clampSeatLimit(seatLimit);
  await query(`UPDATE pulse_share_links SET active = FALSE WHERE user_id = $1 AND active = TRUE`, [
    userId,
  ]);
  const id = newId('plink');
  const token = mintToken();
  await query(
    `INSERT INTO pulse_share_links (id, user_id, token, pulse_count, active, seat_limit)
     VALUES ($1,$2,$3,0,TRUE,$4)`,
    [id, userId, token, limit]
  );
  return { id, token, pulseCount: 0, limit };
}

export async function deactivatePulseLinks(userId) {
  await query(`UPDATE pulse_share_links SET active = FALSE WHERE user_id = $1 AND active = TRUE`, [
    userId,
  ]);
}

export async function pulseLinkStatus(userId) {
  const enabled = await pulseLinkEnabled(userId);
  if (!enabled) {
    return { enabled: false, token: null, used: 0, limit: PULSE_LINK_LIMIT, spent: false };
  }
  const link = await activeLinkFor(userId);
  if (!link) {
    // Exhausted until they remint — don’t auto-create a new code.
    const { rows } = await query(
      `SELECT seat_limit FROM pulse_share_links
       WHERE user_id = $1
       ORDER BY created_at DESC
       LIMIT 1`,
      [userId]
    );
    const limit = rows[0] ? seatLimitOf(rows[0]) : PULSE_LINK_LIMIT;
    return { enabled: true, token: null, used: limit, limit, spent: true };
  }
  const used = Number(link.pulse_count ?? link.pulseCount ?? 0);
  const limit = seatLimitOf(link);
  return {
    enabled: true,
    token: link.token,
    used,
    limit,
    spent: used >= limit,
  };
}

/** Owner taps Generate: mint a new share code with 1–5 seats and reset the counter. */
export async function remintPulseLink(userId, seatLimit = PULSE_LINK_LIMIT) {
  if (!(await pulseLinkEnabled(userId))) {
    return { ok: false, error: 'Turn on Pulse links in Privacy first.' };
  }
  const link = await mintPulseLink(userId, seatLimit);
  return {
    ok: true,
    enabled: true,
    token: link.token,
    used: 0,
    limit: link.limit,
    spent: false,
  };
}

export async function syncPulseLinkForPrivacy(userId, enabled) {
  if (enabled) {
    const link = await activeLinkFor(userId);
    if (!link) await mintPulseLink(userId);
    return;
  }
  await deactivatePulseLinks(userId);
}

async function hasKnown(viewerId, personId) {
  const { rows } = await query(
    `SELECT 1 FROM known_links WHERE user_id = $1 AND person_id = $2 LIMIT 1`,
    [viewerId, personId]
  );
  return rows.length > 0;
}

async function hasIntro(a, b) {
  const { rows } = await query(
    `SELECT 1 FROM intro_requests
     WHERE status <> 'declined'
       AND ((from_id = $1 AND to_id = $2) OR (from_id = $2 AND to_id = $1))
     LIMIT 1`,
    [a, b]
  );
  return rows.length > 0;
}

async function inCircle(a, b) {
  const { rows } = await query(
    `SELECT 1 FROM connections WHERE user_id = $1 AND person_id = $2 LIMIT 1`,
    [a, b]
  );
  return rows.length > 0;
}

/** Stranger path: sender does not have the recipient in Known, and no intro opened the channel. */
export async function isStrangerPulse(senderId, recipientId) {
  if (!senderId || !recipientId || senderId === recipientId) return false;
  if (await inCircle(senderId, recipientId)) return false;
  if (await hasKnown(senderId, recipientId)) return false;
  if (await hasIntro(senderId, recipientId)) return false;
  return true;
}

export async function findPulseLinkByToken(token) {
  const normalized = String(token || '').trim().toLowerCase();
  if (!/^pl-[a-f0-9]+$/i.test(normalized)) return null;
  const { rows } = await query(
    `SELECT * FROM pulse_share_links WHERE LOWER(token) = $1 LIMIT 1`,
    [normalized]
  );
  return rows[0] || null;
}

export async function openPulseLink({ senderId, token }) {
  const link = await findPulseLinkByToken(token);
  if (!link) {
    return { ok: false, error: 'That Pulse link isn’t valid.' };
  }
  if (!link.active) {
    return { ok: false, code: 'link_reset', error: PULSE_LINK_RESET_ERROR };
  }
  if (link.user_id === senderId) {
    return { ok: false, error: 'That’s your own Pulse link.' };
  }
  if (!(await pulseLinkEnabled(link.user_id))) {
    return { ok: false, error: 'They aren’t taking Pulse from a link.' };
  }
  if (Number(link.pulse_count) >= seatLimitOf(link)) {
    return { ok: false, code: 'link_reset', error: PULSE_LINK_RESET_ERROR };
  }
  if (!(await isStrangerPulse(senderId, link.user_id))) {
    return {
      ok: false,
      error: 'This link is for people who don’t already have them in Known and weren’t introduced.',
    };
  }
  const { rows } = await query(`SELECT id, name FROM users WHERE id = $1`, [link.user_id]);
  if (!rows[0]) return { ok: false, error: 'That Pulse link isn’t valid.' };
  return {
    ok: true,
    linkId: link.id,
    peerId: link.user_id,
    peerName: rows[0].name || 'Member',
  };
}

/**
 * Existing thread can continue on the stranger path.
 * Recipient may always reply.
 * A stranger who already messaged on this link can keep the thread going even after
 * the share link resets for new people. New strangers need an active under-quota link.
 */
export async function pulseLinkAllows(userId, peerId) {
  const key = [userId, peerId].sort().join('|');
  const { rows } = await query(
    `SELECT pulse_link_id FROM note_threads WHERE pair_key = $1 LIMIT 1`,
    [key]
  );
  const linkId = rows[0]?.pulse_link_id;
  if (!linkId) return { ok: false };
  const { rows: links } = await query(`SELECT * FROM pulse_share_links WHERE id = $1 LIMIT 1`, [
    linkId,
  ]);
  const link = links[0];
  if (!link) return { ok: false };
  if (userId === link.user_id) return { ok: true, recipientReply: true, linkId };
  if (peerId !== link.user_id) return { ok: false };
  if (!(await pulseLinkEnabled(link.user_id))) {
    return { ok: false, error: 'They aren’t taking Pulse from a link.' };
  }
  if (!(await isStrangerPulse(userId, link.user_id))) return { ok: false };

  const { rows: prior } = await query(
    `SELECT 1 FROM pulse_link_senders WHERE link_id = $1 AND sender_id = $2 LIMIT 1`,
    [linkId, userId]
  );
  if (prior[0]) {
    return { ok: true, linkId, continuing: true };
  }

  if (!link.active || Number(link.pulse_count) >= seatLimitOf(link)) {
    return { ok: false, reset: true, code: 'link_reset', error: PULSE_LINK_RESET_ERROR };
  }
  return { ok: true, linkId };
}

/**
 * Count one unique stranger who messaged via this link.
 * Repeat messages from the same person do not consume another seat.
 * At five people, retire the link, mint a new one, and notify the recipient.
 */
export async function recordPulseOnLink(linkId, senderId) {
  if (!linkId || !senderId) return null;
  const { rows } = await query(`SELECT * FROM pulse_share_links WHERE id = $1 LIMIT 1`, [linkId]);
  const link = rows[0];
  if (!link) return { ok: false };
  if (link.user_id === senderId) return null;

  const { rows: prior } = await query(
    `SELECT 1 FROM pulse_link_senders WHERE link_id = $1 AND sender_id = $2 LIMIT 1`,
    [linkId, senderId]
  );
  // Same person messaging again never burns another seat — including after reset.
  if (prior[0]) {
    return { ok: true, reset: false, used: Number(link.pulse_count), duplicate: true };
  }

  const limit = seatLimitOf(link);
  if (!link.active || Number(link.pulse_count) >= limit) {
    return { ok: false };
  }

  const inserted = await query(
    `INSERT INTO pulse_link_senders (link_id, sender_id) VALUES ($1,$2)
     ON CONFLICT DO NOTHING
     RETURNING link_id`,
    [linkId, senderId]
  );
  if (!inserted.rows[0]) {
    return { ok: true, reset: false, used: Number(link.pulse_count), duplicate: true };
  }

  const { rows: bumped } = await query(
    `UPDATE pulse_share_links
     SET pulse_count = pulse_count + 1
     WHERE id = $1 AND active = TRUE AND pulse_count < $2
     RETURNING *`,
    [linkId, limit]
  );
  const next = bumped[0];
  if (!next) return { ok: false };
  if (Number(next.pulse_count) < limit) {
    return { ok: true, reset: false, used: Number(next.pulse_count) };
  }
  // Hit the seat limit — retire this code. Owner remints from Add / Privacy.
  await query(`UPDATE pulse_share_links SET active = FALSE WHERE id = $1`, [linkId]);
  await insertNotification({
    userId: link.user_id,
    title: 'Pulse link full',
    body: `Your Pulse link reached ${limit} ${limit === 1 ? 'person' : 'people'}. Generate a new one to share.`,
    action: 'pulse_link',
  });
  return { ok: true, reset: true, used: limit };
}

/**
 * Closing a stranger-link Pulse wipes the connection.
 * Known, Circle, notes, gate reports, and thread notifications all go.
 * The recipient's share link itself stays.
 */
export async function destroyStrangerPulse(thread) {
  if (!thread?.id || !thread.pulse_link_id) return { ok: false };
  const a = thread.a_id;
  const b = thread.b_id;
  await query(`DELETE FROM note_gate_reports WHERE thread_id = $1`, [thread.id]).catch(() => {});
  await query(`DELETE FROM notifications WHERE ask_id = $1`, [thread.id]).catch(() => {});
  await query(`DELETE FROM note_messages WHERE thread_id = $1`, [thread.id]);
  await query(`DELETE FROM note_threads WHERE id = $1`, [thread.id]);
  if (a && b) {
    await query(
      `DELETE FROM known_links
       WHERE (user_id = $1 AND person_id = $2) OR (user_id = $2 AND person_id = $1)`,
      [a, b]
    );
    await unlinkUsers(a, b);
  }
  return { ok: true, destroyed: true };
}
