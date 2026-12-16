import { newId } from './auth.js';
import { query } from './db.js';
import { phoneDigits, toE164 } from './sms.js';

/** US-friendly phone key for Known pending match (last 10 digits). */
export function knownPhoneKey(raw) {
  let d = phoneDigits(raw);
  if (d.length === 11 && d.startsWith('1')) d = d.slice(1);
  if (d.length > 10) d = d.slice(-10);
  return d;
}

const COLORS = ['#A78BFA', '#67E8F9', '#34D399', '#F9A8D4', '#FDBA74', '#93C5FD', '#C4B5FD', '#FDE68A'];

/**
 * Match keys for the existing Surya Khanna account in Postgres.
 * Never used to create a new user — only to find the real row for Circle links.
 */
export const SURYA = {
  name: 'Surya Khanna',
  phone: '+19297861716',
  phoneDigits: '9297861716',
};

function colorFor(id) {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0;
  return COLORS[h % COLORS.length];
}

function initials(name) {
  return (
    String(name || '')
      .split(/\s+/)
      .filter(Boolean)
      .map((n) => n[0])
      .join('')
      .slice(0, 2)
      .toUpperCase() || '??'
  );
}

/**
 * Apply a member's privacy preferences for the viewer.
 * Direct (degree 1): profession/interests toggles.
 * In-reach (degree 2): FoF discovery, ghost mode, profession/interests.
 * Returns null when FoF discovery is off (caller should drop the person).
 */
export function applyPrivacyToPerson(person, privacy, degree, opts = {}) {
  const priv = privacy || {};
  if (degree === 2 && priv.allowFoFDiscovery === false && !opts.keepFoF) return null;

  const next = { ...person };
  if (priv.showProfession === false) {
    next.showProfession = false;
    next.profession = '';
  }
  if (priv.showInterests === false) next.interests = [];
  if (priv.showLocation === false) {
    next.showLocation = false;
    next.location = '';
  }
  // Company is a work detail. Direct Circle can see it. Friends-of-friends only if shared.
  if (degree === 2 && !priv.shareProfessionalConnections) next.company = '';

  // Never leak preferred contact / credentials beyond mutual Circle (degree 1).
  if (degree !== 1) {
    next.contactChannel = undefined;
    next.contactHandle = '';
    next.credential = undefined;
    next.channel = undefined;
    next.phone = undefined;
    next.email = undefined;
  }

  // Ghost to 2nds: ? avatar, no name/photo. Profession + place stay public unless toggled off.
  // Skip once an intro is accepted — they can Message with a real identity.
  if (degree === 2 && priv.ghostToSecond === true && !opts.revealIdentity) {
    next.ghostToSecond = true;
    next.confidential = true;
    next.name = 'Confidential';
    next.firstName = 'Confidential';
    next.photo = '';
    next.initials = '?';
    next.bio = '';
    next.interests = [];
    next.contactChannel = undefined;
    next.contactHandle = '';
    next.username = undefined;
  }

  next.allowIntroRequests = priv.allowIntroRequests !== false;
  // Legacy: turning off intro requests also opted out of making introductions.
  next.allowMakeIntros =
    priv.allowMakeIntros === false
      ? false
      : priv.allowMakeIntros == null && priv.allowIntroRequests === false
        ? false
        : true;
  next.shareProfessionalConnections = !!priv.shareProfessionalConnections;
  return next;
}

export function parsePrivacy(raw) {
  if (!raw) return {};
  if (typeof raw === 'object') return raw;
  try {
    return JSON.parse(raw);
  } catch {
    return {};
  }
}

export function allowsIntroRequests(privacy) {
  return parsePrivacy(privacy).allowIntroRequests !== false;
}

export function allowsMakingIntros(privacy) {
  const priv = parsePrivacy(privacy);
  if (priv.allowMakeIntros === false) return false;
  if (priv.allowMakeIntros == null && priv.allowIntroRequests === false) return false;
  return true;
}

/** Peers whose identity is open after an accepted intro (not Circle). */
export async function introRevealedPeerIds(userId) {
  if (!userId) return new Set();
  const { rows } = await query(
    `SELECT DISTINCT CASE
       WHEN from_id = $1 THEN to_id
       ELSE from_id
     END AS peer_id
     FROM intro_requests
     WHERE status IN ('channel_open', 'accepted')
       AND (from_id = $1 OR to_id = $1)`,
    [userId]
  ).catch(() => ({ rows: [] }));
  return new Set(rows.map((r) => r.peer_id).filter(Boolean));
}

export function rowToPerson(row, degree = 1, via, viaId, opts) {
  const name = row.name || 'Member';
  const interests = Array.isArray(row.interests)
    ? row.interests
    : typeof row.interests === 'string'
      ? (() => {
          try {
            return JSON.parse(row.interests);
          } catch {
            return [];
          }
        })()
      : [];
  const bridgeId = viaId || row.via_id || undefined;
  const bridgeName = via || row.via_name || undefined;
  const base = {
    id: row.id,
    name,
    firstName: row.first_name || name.split(/\s+/)[0] || 'Member',
    profession: row.profession || 'Member',
    company: row.company || '',
    location: row.location || '',
    interests,
    bio: row.bio || '',
    degree,
    via: bridgeName || undefined,
    viaId: bridgeId || undefined,
    bridges:
      bridgeId || bridgeName
        ? [{ id: bridgeId || '', name: bridgeName || 'Mutual' }]
        : undefined,
    verified: false,
    color: colorFor(row.id),
    initials: initials(name),
    photo: row.photo || '',
    // Reach-out is Circle Pulse only — never surface WhatsApp / iMessage / email prefs.
    contactChannel: degree === 1 ? 'mycircle' : undefined,
    contactHandle: '',
    username: degree === 1 ? row.username : undefined,
    layer: 'circle',
  };
  return applyPrivacyToPerson(base, parsePrivacy(row.privacy), degree, opts);
}

/**
 * Find the existing Surya Khanna user row.
 * Never creates an account — phone, name, or known usernames only.
 */
export async function findSurya() {
  const { rows } = await query(
    `SELECT * FROM users
     WHERE phone IN ($1, $2)
        OR LOWER(TRIM(name)) = LOWER($3)
        OR (LOWER(first_name) = 'surya' AND LOWER(last_name) IN ('khanna', 'kanna'))
        OR LOWER(username) IN ('suryakanna', 'suryakhanna', 'founder')
     ORDER BY
       CASE
         WHEN phone IN ($1, $2) THEN 0
         WHEN LOWER(TRIM(name)) = LOWER($3) THEN 1
         WHEN LOWER(first_name) = 'surya' AND LOWER(last_name) IN ('khanna', 'kanna') THEN 2
         WHEN LOWER(username) IN ('suryakanna', 'suryakhanna') THEN 3
         WHEN LOWER(username) = 'founder' THEN 4
         ELSE 5
       END,
       created_at ASC
     LIMIT 1`,
    [SURYA.phone, SURYA.phoneDigits, SURYA.name]
  );
  return rows[0] || null;
}

/** @deprecated use findSurya */
export async function findFounder() {
  return findSurya();
}

/**
 * Resolve the existing Surya account for Circle linking.
 * Does not create or rewrite the account — returns null if not found.
 */
export async function ensureSuryaUser() {
  return findSurya();
}

export async function insertNotification({ userId, title, body, personId, action, askId }) {
  if (!userId || !title) return;
  try {
    await query(
      `INSERT INTO notifications (id, user_id, title, body, time_label, person_id, unread, action, ask_id)
       VALUES ($1,$2,$3,$4,'Just now',$5,TRUE,$6,$7)`,
      [newId('n'), userId, title, body || '', personId || null, action || null, askId || null]
    );
  } catch (err) {
    console.warn('insertNotification failed', {
      userId,
      action,
      askId,
      error: err?.message || String(err),
    });
  }
  // Fan-out to device even if the inbox insert failed earlier — still try push.
  try {
    const { sendPushToUser } = await import('./push.js');
    void sendPushToUser(userId, { title, body, personId, action, askId });
  } catch (err) {
    console.warn('push fan-out failed', err?.message || err);
  }
}

export async function linkUsers(a, b) {
  if (!a || !b || a === b) return;
  const id1 = newId('c');
  const id2 = newId('c');
  await query(
    `INSERT INTO connections (id, user_id, person_id) VALUES ($1,$2,$3)
     ON CONFLICT (user_id, person_id) DO NOTHING`,
    [id1, a, b]
  );
  await query(
    `INSERT INTO connections (id, user_id, person_id) VALUES ($1,$2,$3)
     ON CONFLICT (user_id, person_id) DO NOTHING`,
    [id2, b, a]
  );
  // Circle supersedes soft Known — drop both directions so orbit isn't split.
  await query(`DELETE FROM known_links WHERE (user_id = $1 AND person_id = $2) OR (user_id = $2 AND person_id = $1)`, [
    a,
    b,
  ]);
}

/** Remove mutual Circle edges both ways. */
export async function unlinkUsers(a, b) {
  if (!a || !b || a === b) return;
  await query(`DELETE FROM connections WHERE user_id = $1 AND person_id = $2`, [a, b]);
  await query(`DELETE FROM connections WHERE user_id = $1 AND person_id = $2`, [b, a]);
}

/** One-way soft Known (viewer → person). Mutual Known is promoted separately. */
export async function addKnownLink(viewerId, personId) {
  if (!viewerId || !personId || viewerId === personId) return;
  await query(
    `INSERT INTO known_links (id, user_id, person_id) VALUES ($1,$2,$3)
     ON CONFLICT (user_id, person_id) DO NOTHING`,
    [newId('k'), viewerId, personId]
  );
}

/** Stable personal invite code — joiner soft-adds the inviter (Known). */
export async function getOrCreateReferralCode(userId) {
  if (!userId) return null;
  const existing = await query(`SELECT referral_code FROM users WHERE id = $1`, [userId]);
  if (existing.rows[0]?.referral_code) return existing.rows[0].referral_code;
  for (let i = 0; i < 8; i++) {
    const code = `ref-${Math.random().toString(36).slice(2, 8)}`;
    try {
      const { rows } = await query(
        `UPDATE users SET referral_code = $2
         WHERE id = $1 AND (referral_code IS NULL OR referral_code = '')
         RETURNING referral_code`,
        [userId, code]
      );
      if (rows[0]?.referral_code) return rows[0].referral_code;
      const again = await query(`SELECT referral_code FROM users WHERE id = $1`, [userId]);
      if (again.rows[0]?.referral_code) return again.rows[0].referral_code;
    } catch {
      /* unique collision — retry */
    }
  }
  return null;
}

/**
 * Invitee used inviter's app link → add inviter onto invitee's Known.
 * If the inviter already saved the invitee, mutual Known promotes both to Circle.
 */
export async function applyReferral({ joinerId, code }) {
  const raw = String(code || '').trim().toLowerCase();
  if (!joinerId || !raw) return { ok: false, status: 400, error: 'Missing invite.' };
  const normalized = raw.startsWith('ref-') ? raw : `ref-${raw}`;
  const { rows } = await query(
    `SELECT id, name, first_name FROM users WHERE LOWER(referral_code) = $1 LIMIT 1`,
    [normalized]
  );
  const inviter = rows[0];
  if (!inviter) return { ok: false, status: 404, error: 'That invite isn’t valid.' };
  if (inviter.id === joinerId) {
    return { ok: false, status: 400, error: 'That’s your own invite.' };
  }
  if (await areConnected(joinerId, inviter.id)) {
    return {
      ok: true,
      alreadyConnected: true,
      inviter: { id: inviter.id, name: inviter.name || 'Member' },
    };
  }
  await addKnownLink(joinerId, inviter.id);
  const promo = await promoteMutualKnown(joinerId, inviter.id);
  if (promo.connected) {
    return {
      ok: true,
      connected: true,
      inviter: { id: inviter.id, name: inviter.name || 'Member' },
    };
  }
  const joiner = await query(`SELECT name, first_name FROM users WHERE id = $1`, [joinerId]);
  const joinerName = joiner.rows[0]?.name || 'Someone';
  const first = (joiner.rows[0]?.first_name || joinerName.split(/\s+/)[0] || 'Someone').trim();
  await insertNotification({
    userId: inviter.id,
    title: `${first} joined via your invite`,
    body: `${first} saved you as Known. Save them back and you’ll both land in Circle.`,
    personId: joinerId,
    action: 'connect',
  });
  return {
    ok: true,
    connected: false,
    inviter: { id: inviter.id, name: inviter.name || 'Member' },
  };
}

/**
 * Mutual Known = both soft-added each other (phone-matched user ids).
 * The second Known add promotes both people into Circle.
 */
export async function areMutualKnown(a, b) {
  if (!a || !b || a === b) return false;
  const { rows } = await query(
    `SELECT COUNT(*)::int AS n FROM known_links
     WHERE (user_id = $1 AND person_id = $2) OR (user_id = $2 AND person_id = $1)`,
    [a, b]
  );
  return (rows[0]?.n || 0) >= 2;
}

/**
 * If both people have Known-added each other, write the Circle edge and notify both.
 * Safe to call after every Known save — no-ops until the pair is mutual.
 */
export async function promoteMutualKnown(a, b) {
  if (!a || !b || a === b) return { connected: false };
  if (await areConnected(a, b)) {
    return { connected: true, alreadyConnected: true, mutualKnown: false };
  }
  if (!(await areMutualKnown(a, b))) return { connected: false };
  await linkUsers(a, b);
  const { rows } = await query(`SELECT id, name FROM users WHERE id = $1 OR id = $2`, [a, b]);
  const nameOf = (id) => rows.find((r) => r.id === id)?.name || 'Member';
  await insertNotification({
    userId: a,
    title: 'You’re connected',
    body: `${nameOf(b)} is now in your Circle.`,
    personId: b,
    action: 'connect',
  });
  await insertNotification({
    userId: b,
    title: 'You’re connected',
    body: `${nameOf(a)} is now in your Circle.`,
    personId: a,
    action: 'connect',
  });
  return { connected: true, mutualKnown: true, alreadyConnected: false };
}

/** Already have a Circle edge (either direction is enough; edges are written both ways). */
export async function areConnected(a, b) {
  if (!a || !b || a === b) return false;
  const { rows } = await query(
    `SELECT 1 FROM connections WHERE user_id = $1 AND person_id = $2 LIMIT 1`,
    [a, b]
  );
  return !!rows[0];
}

/** Soft-add someone not on Circle yet — notify inviter when that phone signs up. */
export async function addKnownPending(viewerId, phoneRaw, name = '') {
  const key = knownPhoneKey(phoneRaw);
  if (!viewerId || key.length < 10) return null;
  const phone = toE164(phoneRaw) || key;
  const id = newId('kp');
  await query(
    `INSERT INTO known_pending (id, user_id, phone, phone_key, name)
     VALUES ($1,$2,$3,$4,$5)
     ON CONFLICT (user_id, phone_key) DO UPDATE SET
       name = CASE WHEN EXCLUDED.name <> '' THEN EXCLUDED.name ELSE known_pending.name END,
       phone = EXCLUDED.phone`,
    [id, viewerId, phone, key, String(name || '').trim()]
  );
  return { phone, phoneKey: key };
}

export async function listKnownPending(userId) {
  const { rows } = await query(
    `SELECT phone, phone_key AS "phoneKey", name, created_at AS "createdAt"
     FROM known_pending WHERE user_id = $1 ORDER BY created_at DESC`,
    [userId]
  );
  return rows;
}

/**
 * When a phone joins Circle: promote pending → known_links + inbox notify.
 * Returns how many inviters were notified.
 */
export async function resolveKnownPendingOnSignup(newUserId, phoneRaw, joinerName = '') {
  const key = knownPhoneKey(phoneRaw);
  if (!newUserId || key.length < 10) return 0;
  const { rows } = await query(
    `SELECT id, user_id, name FROM known_pending WHERE phone_key = $1`,
    [key]
  );
  if (!rows.length) return 0;
  const display = String(joinerName || '').trim() || 'Someone';
  const first = display.split(/\s+/)[0] || display;
  let n = 0;
  for (const row of rows) {
    if (!row.user_id || row.user_id === newUserId) continue;
    await addKnownLink(row.user_id, newUserId);
    await query(`DELETE FROM known_pending WHERE id = $1`, [row.id]);
    const promo = await promoteMutualKnown(row.user_id, newUserId);
    if (!promo.connected) {
      await insertNotification({
        userId: row.user_id,
        title: `${first} joined Circle`,
        body: `${first} is on Circle now. Save them as Known — if they save you too, you’re both in Circle.`,
        personId: newUserId,
        action: 'connect',
      });
    }
    n += 1;
  }
  return n;
}

export async function knownForUser(userId) {
  const { rows } = await query(
    `SELECT u.id, u.username, u.name, u.first_name, u.last_name, u.channel, u.credential,
            COALESCE(p.location, '') AS location,
            COALESCE(p.profession, 'Member') AS profession,
            COALESCE(p.company, '') AS company,
            COALESCE(p.bio, '') AS bio,
            COALESCE(p.photo, '') AS photo,
            COALESCE(p.interests, '[]'::jsonb) AS interests,
            COALESCE(p.privacy, '{}'::jsonb) AS privacy
     FROM known_links k
     JOIN users u ON u.id = k.person_id
     LEFT JOIN profiles p ON p.user_id = u.id
     WHERE k.user_id = $1
     ORDER BY k.created_at ASC`,
    [userId]
  );
  return rows
    .map((r) => {
      const person = rowToPerson(r, 1, undefined);
      if (!person) return null;
      // Soft Known is not Circle — never ship preferred contact.
      return {
        ...person,
        layer: 'known',
        source: 'contacts',
        contactChannel: undefined,
        contactHandle: '',
      };
    })
    .filter(Boolean);
}

/** Most recent account whose first_name matches (case-insensitive). */
export async function findUserByFirstName(firstName) {
  const name = String(firstName || '').trim();
  if (!name) return null;
  const { rows } = await query(
    `SELECT * FROM users
     WHERE LOWER(first_name) = LOWER($1)
        OR LOWER(SPLIT_PART(name, ' ', 1)) = LOWER($1)
     ORDER BY created_at DESC
     LIMIT 1`,
    [name]
  );
  return rows[0] || null;
}

/** Link every member ↔ existing Surya so he is in every Circle (and they appear in his). */
export async function backfillFounderConnections() {
  const surya = await findSurya();
  if (!surya) return { linked: 0, suryaId: null, missing: true };
  const { rows } = await query(
    `SELECT id FROM users
     WHERE id <> $1
       AND COALESCE(phone, '') NOT IN (
         '+12125551001', '+12125551002', '2125551001', '2125551002',
         '+15555228243', '5555228243',
         '+15554787672', '5554787672',
         '+15556106679', '5556106679'
       )
       AND LOWER(COALESCE(username, '')) NOT IN ('arjunsim1001', 'nimishtester1002')`,
    [surya.id]
  );
  let linked = 0;
  for (const r of rows) {
    await linkUsers(r.id, surya.id);
    linked += 1;
  }
  return { linked, suryaId: surya.id };
}

/** If someone lists `userId`, list them back (and the reverse). */
export async function healEdgesForUser(userId) {
  if (!userId) return;
  const { rows } = await query(
    `SELECT user_id AS other
     FROM connections
     WHERE person_id = $1
       AND NOT EXISTS (
         SELECT 1 FROM connections mine
         WHERE mine.user_id = $1 AND mine.person_id = connections.user_id
       )`,
    [userId]
  );
  for (const r of rows) {
    await query(
      `INSERT INTO connections (id, user_id, person_id) VALUES ($1,$2,$3)
       ON CONFLICT (user_id, person_id) DO NOTHING`,
      [newId('c'), userId, r.other]
    );
    await query(`DELETE FROM known_links WHERE (user_id = $1 AND person_id = $2) OR (user_id = $2 AND person_id = $1)`, [
      userId,
      r.other,
    ]);
  }
}

/** Repair one-way Circle rows so both people see the same edge. */
export async function healConnectionSymmetry() {
  const { rows } = await query(
    `SELECT c.user_id, c.person_id
     FROM connections c
     WHERE NOT EXISTS (
       SELECT 1 FROM connections r
       WHERE r.user_id = c.person_id AND r.person_id = c.user_id
     )`
  );
  for (const r of rows) {
    await query(
      `INSERT INTO connections (id, user_id, person_id) VALUES ($1,$2,$3)
       ON CONFLICT (user_id, person_id) DO NOTHING`,
      [newId('c'), r.person_id, r.user_id]
    );
  }
  return { healed: rows.length };
}

export async function networkForUser(userId, username) {
  await healEdgesForUser(userId);
  const revealed = await introRevealedPeerIds(userId);
  const first = await query(
    `SELECT u.id, u.username, u.name, u.first_name, u.last_name, u.channel, u.credential,
            COALESCE(p.location, '') AS location,
            COALESCE(p.profession, 'Member') AS profession,
            COALESCE(p.company, '') AS company,
            COALESCE(p.bio, '') AS bio,
            COALESCE(p.photo, '') AS photo,
            COALESCE(p.interests, '[]'::jsonb) AS interests,
            COALESCE(p.privacy, '{}'::jsonb) AS privacy
     FROM connections c
     JOIN users u ON u.id = c.person_id
     LEFT JOIN profiles p ON p.user_id = u.id
     WHERE c.user_id = $1
     ORDER BY
       CASE
         WHEN LOWER(TRIM(u.name)) = 'surya khanna' THEN 0
         WHEN LOWER(u.username) IN ('suryakanna', 'suryakhanna', 'founder') THEN 0
         ELSE 1
       END,
       u.created_at ASC`,
    [userId]
  );

  const firstPeople = first.rows
    .map((r) => rowToPerson(r, 1, undefined))
    .filter(Boolean);

  // Friends-of-friends through your directs (including through Surya).
  const second = await query(
    `SELECT u.id, u.username, u.name, u.first_name, u.last_name, u.channel, u.credential,
            COALESCE(p.location, '') AS location,
            COALESCE(p.profession, 'Member') AS profession,
            COALESCE(p.company, '') AS company,
            COALESCE(p.bio, '') AS bio,
            COALESCE(p.photo, '') AS photo,
            COALESCE(p.interests, '[]'::jsonb) AS interests,
            COALESCE(p.privacy, '{}'::jsonb) AS privacy,
            via.id AS via_id,
            via.name AS via_name,
            via.first_name AS via_first_name
     FROM connections c1
     JOIN connections c2 ON c2.user_id = c1.person_id
     JOIN users u ON u.id = c2.person_id
     JOIN users via ON via.id = c1.person_id
     LEFT JOIN profiles p ON p.user_id = u.id
     WHERE c1.user_id = $1
       AND u.id <> $1
       AND NOT EXISTS (
         SELECT 1 FROM connections mine
         WHERE mine.user_id = $1 AND mine.person_id = u.id
       )
     ORDER BY u.created_at ASC, via.name ASC`,
    [userId]
  );

  /** @type {Map<string, ReturnType<typeof rowToPerson>>} */
  const secondById = new Map();
  for (const r of second.rows) {
    const viaId = r.via_id || undefined;
    const viaName = r.via_name || undefined;
    const person = rowToPerson(r, 2, viaName, viaId, {
      revealIdentity: revealed.has(r.id),
    });
    if (!person) continue;
    const existing = secondById.get(r.id);
    if (!existing) {
      secondById.set(r.id, person);
      continue;
    }
    if (!viaId && !viaName) continue;
    const bridges = existing.bridges || [];
    if (viaId ? bridges.some((b) => b.id === viaId) : bridges.some((b) => b.name === viaName)) {
      continue;
    }
    existing.bridges = [...bridges, { id: viaId || '', name: viaName || 'Mutual' }];
    if (!existing.viaId && viaId) {
      existing.viaId = viaId;
      existing.via = viaName;
    }
  }

  return { first: firstPeople, second: [...secondById.values()] };
}
