/**
 * Founder ops — product KPIs + activity log + gate-report helpers.
 */
import { query } from './db.js';

/** Registered accounts for the founder KPI console. Never includes password hashes. */
export async function listAccounts() {
  const { rows } = await query(
    `SELECT
       u.id,
       COALESCE(NULLIF(p.name, ''), u.name, '') AS name,
       COALESCE(p.location, '') AS location,
       COALESCE(p.profession, '') AS profession,
       COALESCE(p.company, '') AS company,
       COALESCE(u.phone, '') AS phone,
       COALESCE(u.username, '') AS username,
       u.created_at
     FROM users u
     LEFT JOIN profiles p ON p.user_id = u.id
     ORDER BY u.created_at DESC`
  );
  return rows.map((r) => ({
    id: r.id,
    name: r.name || '',
    location: r.location || '',
    profession: r.profession || '',
    company: r.company || '',
    phone: r.phone || '',
    username: r.username || '',
    createdAt: r.created_at,
  }));
}

const EXCLUDE = `LOWER(username) NOT IN ('founder','suryakanna','suryakhanna')`;

/**
 * Unified recent activity: Circle bonds, Known adds, intros, and Notes chats.
 * Each source is queried separately so one missing table cannot blank the feed.
 */
export async function activityLog({ limit = 60 } = {}) {
  const lim = Math.min(120, Math.max(10, Number(limit) || 60));
  const empty = { rows: [] };
  const [circle, known, pending, chats, intros] = await Promise.all([
    query(
      `
      SELECT
        c.created_at AS at,
        'circle'::text AS kind,
        COALESCE(ua.name, 'Someone') AS actor,
        COALESCE(ub.name, 'Someone') AS peer,
        ''::text AS detail,
        c.id AS ref
      FROM connections c
      JOIN users ua ON ua.id = c.user_id
      JOIN users ub ON ub.id = c.person_id
      WHERE c.user_id < c.person_id
      ORDER BY c.created_at DESC
      LIMIT $1
      `,
      [lim]
    ).catch(() => empty),
    query(
      `
      SELECT
        k.created_at AS at,
        'known'::text AS kind,
        COALESCE(ua.name, 'Someone') AS actor,
        COALESCE(ub.name, 'Someone') AS peer,
        ''::text AS detail,
        k.id AS ref
      FROM known_links k
      JOIN users ua ON ua.id = k.user_id
      JOIN users ub ON ub.id = k.person_id
      ORDER BY k.created_at DESC
      LIMIT $1
      `,
      [lim]
    ).catch(() => empty),
    query(
      `
      SELECT
        kp.created_at AS at,
        'known_pending'::text AS kind,
        COALESCE(ua.name, 'Someone') AS actor,
        COALESCE(NULLIF(kp.name, ''), kp.phone, 'Invitee') AS peer,
        'not on Circle yet'::text AS detail,
        kp.id AS ref
      FROM known_pending kp
      JOIN users ua ON ua.id = kp.user_id
      ORDER BY kp.created_at DESC
      LIMIT $1
      `,
      [lim]
    ).catch(() => empty),
    query(
      `
      SELECT
        m.created_at AS at,
        'chat'::text AS kind,
        COALESCE(ua.name, 'Someone') AS actor,
        COALESCE(ub.name, 'Someone') AS peer,
        LEFT(m.body, 120) AS detail,
        m.id AS ref
      FROM note_messages m
      JOIN note_threads t ON t.id = m.thread_id
      JOIN users ua ON ua.id = m.from_id
      JOIN users ub ON ub.id = CASE WHEN t.a_id = m.from_id THEN t.b_id ELSE t.a_id END
      ORDER BY m.created_at DESC
      LIMIT $1
      `,
      [lim]
    ).catch(() => empty),
    query(
      `
      SELECT
        i.created_at AS at,
        CASE
          WHEN i.status IN ('channel_open', 'accepted') THEN 'intro_open'
          ELSE 'intro'
        END AS kind,
        COALESCE(NULLIF(i.from_name, ''), fa.name, 'Someone') AS actor,
        COALESCE(NULLIF(i.to_name, ''), ta.name, 'Someone') AS peer,
        COALESCE(NULLIF(i.bridge_name, ''), '') AS detail,
        i.id AS ref
      FROM intro_requests i
      LEFT JOIN users fa ON fa.id = i.from_id
      LEFT JOIN users ta ON ta.id = i.to_id
      ORDER BY i.created_at DESC
      LIMIT $1
      `,
      [lim]
    ).catch(() => empty),
  ]);

  const merged = [
    ...(circle.rows || []),
    ...(known.rows || []),
    ...(pending.rows || []),
    ...(chats.rows || []),
    ...(intros.rows || []),
  ]
    .map((r) => ({
      at: r.at ? new Date(r.at).getTime() : 0,
      kind: r.kind,
      actor: r.actor,
      peer: r.peer,
      detail: r.detail || '',
      ref: r.ref,
    }))
    .sort((a, b) => (b.at || 0) - (a.at || 0))
    .slice(0, lim);

  return merged;
}

export async function productKpis() {
  const [
    members,
    circleEdges,
    knownLinks,
    introsOpen,
    introsDone,
    noteThreadsOpen,
    noteMsgs7d,
    noteMsgsAll,
    gateOpen,
    gateAllow,
    gateKeep,
    gateAll,
    bugsOpen,
    bugsQueued,
    bugsFixed,
    bugsAll,
  ] = await Promise.all([
    query(`SELECT COUNT(*)::int AS n FROM users WHERE ${EXCLUDE}`),
    query(`SELECT COUNT(*)::int AS n FROM connections`),
    query(`SELECT COUNT(*)::int AS n FROM known_links`).catch(() => ({ rows: [{ n: 0 }] })),
    query(
      `SELECT COUNT(*)::int AS n FROM intro_requests
       WHERE status IN ('pending','awaiting_target')`
    ),
    query(
      `SELECT COUNT(*)::int AS n FROM intro_requests
       WHERE status IN ('channel_open','accepted')`
    ),
    query(`SELECT COUNT(*)::int AS n FROM note_threads WHERE status = 'open'`).catch(() => ({
      rows: [{ n: 0 }],
    })),
    query(
      `SELECT COUNT(*)::int AS n FROM note_messages
       WHERE created_at > NOW() - INTERVAL '7 days'`
    ).catch(() => ({ rows: [{ n: 0 }] })),
    query(`SELECT COUNT(*)::int AS n FROM note_messages`).catch(() => ({ rows: [{ n: 0 }] })),
    query(
      `SELECT COUNT(*)::int AS n FROM note_gate_reports WHERE status = 'open'`
    ).catch(() => ({ rows: [{ n: 0 }] })),
    query(
      `SELECT COUNT(*)::int AS n FROM note_gate_reports WHERE founder_decision = 'allow'`
    ).catch(() => ({ rows: [{ n: 0 }] })),
    query(
      `SELECT COUNT(*)::int AS n FROM note_gate_reports WHERE founder_decision = 'keep_block'`
    ).catch(() => ({ rows: [{ n: 0 }] })),
    query(`SELECT COUNT(*)::int AS n FROM note_gate_reports`).catch(() => ({ rows: [{ n: 0 }] })),
    query(`SELECT COUNT(*)::int AS n FROM app_bug_reports WHERE status = 'open'`).catch(() => ({
      rows: [{ n: 0 }],
    })),
    query(
      `SELECT COUNT(*)::int AS n FROM app_bug_reports WHERE status = 'queued_fix'`
    ).catch(() => ({ rows: [{ n: 0 }] })),
    query(
      `SELECT COUNT(*)::int AS n FROM app_bug_reports WHERE founder_decision = 'fixed'`
    ).catch(() => ({ rows: [{ n: 0 }] })),
    query(`SELECT COUNT(*)::int AS n FROM app_bug_reports`).catch(() => ({ rows: [{ n: 0 }] })),
  ]);

  return {
    members: members.rows[0]?.n || 0,
    circleEdges: circleEdges.rows[0]?.n || 0,
    knownLinks: knownLinks.rows[0]?.n || 0,
    introsOpen: introsOpen.rows[0]?.n || 0,
    introsDone: introsDone.rows[0]?.n || 0,
    noteThreadsOpen: noteThreadsOpen.rows[0]?.n || 0,
    noteMsgs7d: noteMsgs7d.rows[0]?.n || 0,
    noteMsgsAll: noteMsgsAll.rows[0]?.n || 0,
    gateReportsOpen: gateOpen.rows[0]?.n || 0,
    gateFounderAllow: gateAllow.rows[0]?.n || 0,
    gateFounderKeep: gateKeep.rows[0]?.n || 0,
    gateReportsAll: gateAll.rows[0]?.n || 0,
    bugsOpen: bugsOpen.rows[0]?.n || 0,
    bugsQueued: bugsQueued.rows[0]?.n || 0,
    bugsFixed: bugsFixed.rows[0]?.n || 0,
    bugsAll: bugsAll.rows[0]?.n || 0,
  };
}
