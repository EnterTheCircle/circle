import { hashPassword, newId } from './auth.js';
import { query } from './db.js';

const COLORS = ['#A78BFA', '#67E8F9', '#34D399', '#F9A8D4', '#FDBA74', '#93C5FD', '#C4B5FD', '#FDE68A'];

/** Real founder account — seeded in Postgres, linked into every member’s Circle. */
export const SURYA = {
  username: 'suryakanna',
  name: 'Surya Khanna',
  firstName: 'Surya',
  lastName: 'Khanna',
  phone: '+19297861716',
  phoneDigits: '9297861716',
  email: 'surya@circle.local',
  profession: 'Builder of Circle',
  location: 'New York',
  bio: 'Built Circle so people you already know become reachable again.',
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

export function rowToPerson(row, degree = 1, via, viaId) {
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
  return {
    id: row.id,
    name,
    firstName: row.first_name || name.split(/\s+/)[0] || 'Member',
    profession: row.profession || 'Member',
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
    contactChannel: row.channel || 'email',
    contactHandle: row.credential || '',
    username: row.username,
    layer: 'circle',
  };
}

/** Find Surya’s real user row (by username, legacy founder, or phone). */
export async function findSurya() {
  const { rows } = await query(
    `SELECT * FROM users
     WHERE LOWER(username) IN ('suryakanna', 'suryakhanna', 'founder')
        OR phone IN ($1, $2)
     ORDER BY
       CASE LOWER(username)
         WHEN 'suryakanna' THEN 0
         WHEN 'suryakhanna' THEN 1
         WHEN 'founder' THEN 2
         ELSE 3
       END
     LIMIT 1`,
    [SURYA.phone, SURYA.phoneDigits]
  );
  return rows[0] || null;
}

/** @deprecated use findSurya */
export async function findFounder() {
  return findSurya();
}

/**
 * Ensure the Surya account exists in Postgres so every member can link to him.
 * Idempotent — updates display fields if a legacy founder row is found.
 */
export async function ensureSuryaUser() {
  let row = await findSurya();
  if (row) {
    await query(
      `UPDATE users
       SET username = $2,
           name = $3,
           first_name = $4,
           last_name = $5,
           phone = COALESCE(NULLIF(phone, ''), $6)
       WHERE id = $1`,
      [row.id, SURYA.username, SURYA.name, SURYA.firstName, SURYA.lastName, SURYA.phone]
    );
    await query(
      `INSERT INTO profiles (user_id, name, location, profession, bio, interests, photo, first10k)
       VALUES ($1,$2,$3,$4,$5,'[]'::jsonb,'',TRUE)
       ON CONFLICT (user_id) DO UPDATE SET
         name = EXCLUDED.name,
         location = EXCLUDED.location,
         profession = EXCLUDED.profession,
         bio = EXCLUDED.bio`,
      [row.id, SURYA.name, SURYA.location, SURYA.profession, SURYA.bio]
    );
    const refreshed = await query(`SELECT * FROM users WHERE id = $1`, [row.id]);
    return refreshed.rows[0] || row;
  }

  const id = newId('u');
  const passwordHash = hashPassword(`surya-${id}`, id);
  await query(
    `INSERT INTO users
      (id, email, username, name, first_name, last_name, phone, channel, credential, password_hash)
     VALUES ($1,$2,$3,$4,$5,$6,$7,'email',$8,$9)`,
    [
      id,
      SURYA.email,
      SURYA.username,
      SURYA.name,
      SURYA.firstName,
      SURYA.lastName,
      SURYA.phone,
      SURYA.email,
      passwordHash,
    ]
  );
  await query(
    `INSERT INTO profiles (user_id, name, location, profession, bio, interests, photo, first10k)
     VALUES ($1,$2,$3,$4,$5,'[]'::jsonb,'',TRUE)`,
    [id, SURYA.name, SURYA.location, SURYA.profession, SURYA.bio]
  );
  const created = await query(`SELECT * FROM users WHERE id = $1`, [id]);
  return created.rows[0] || null;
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
}

/** Link every member ↔ Surya so he is in every Circle (and they appear in his). */
export async function backfillFounderConnections() {
  const surya = await ensureSuryaUser();
  if (!surya) return { linked: 0 };
  const { rows } = await query(`SELECT id FROM users WHERE id <> $1`, [surya.id]);
  let linked = 0;
  for (const r of rows) {
    await linkUsers(r.id, surya.id);
    linked += 1;
  }
  return { linked, suryaId: surya.id };
}

export async function networkForUser(userId, username) {
  const first = await query(
    `SELECT u.id, u.username, u.name, u.first_name, u.last_name, u.channel, u.credential,
            COALESCE(p.location, '') AS location,
            COALESCE(p.profession, 'Member') AS profession,
            COALESCE(p.bio, '') AS bio,
            COALESCE(p.photo, '') AS photo,
            COALESCE(p.interests, '[]'::jsonb) AS interests
     FROM connections c
     JOIN users u ON u.id = c.person_id
     LEFT JOIN profiles p ON p.user_id = u.id
     WHERE c.user_id = $1
     ORDER BY
       CASE WHEN LOWER(u.username) = 'suryakanna' THEN 0 ELSE 1 END,
       u.created_at ASC`,
    [userId]
  );

  const firstPeople = first.rows.map((r) => rowToPerson(r, 1, undefined));

  // Friends-of-friends through your directs (including through Surya).
  const second = await query(
    `SELECT u.id, u.username, u.name, u.first_name, u.last_name, u.channel, u.credential,
            COALESCE(p.location, '') AS location,
            COALESCE(p.profession, 'Member') AS profession,
            COALESCE(p.bio, '') AS bio,
            COALESCE(p.photo, '') AS photo,
            COALESCE(p.interests, '[]'::jsonb) AS interests,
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
    const existing = secondById.get(r.id);
    if (!existing) {
      secondById.set(r.id, rowToPerson(r, 2, viaName, viaId));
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
