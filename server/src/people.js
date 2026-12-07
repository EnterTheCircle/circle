import { newId } from './auth.js';
import { query } from './db.js';

const COLORS = ['#A78BFA', '#67E8F9', '#34D399', '#F9A8D4', '#FDBA74', '#93C5FD', '#C4B5FD', '#FDE68A'];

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
  };
}

export async function findFounder() {
  const { rows } = await query(
    `SELECT id FROM users WHERE LOWER(username) = 'founder' LIMIT 1`
  );
  return rows[0] || null;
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

/** Founder auto-link retired — no-op kept for boot compatibility. */
export async function backfillFounderConnections() {
  return { linked: 0 };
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
       AND LOWER(u.username) <> 'founder'
     ORDER BY u.created_at ASC`,
    [userId]
  );

  const firstPeople = first.rows.map((r) => rowToPerson(r, 1, undefined));

  // Second degree: friends-of-friends through your directs (no founder hub).
  // Keep every mutual bridge — do not DISTINCT-collapse multiple vias into one row.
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
       AND LOWER(u.username) <> 'founder'
       AND LOWER(via.username) <> 'founder'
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
    // Keep primary via as the first bridge for orbit clustering.
    if (!existing.viaId && viaId) {
      existing.viaId = viaId;
      existing.via = viaName;
    }
  }

  return { first: firstPeople, second: [...secondById.values()] };
}
