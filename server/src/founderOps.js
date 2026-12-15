/**
 * Founder ops — product KPIs + gate-report queue helpers.
 */
import { query } from './db.js';

const EXCLUDE = `LOWER(username) NOT IN ('founder','suryakanna','suryakhanna')`;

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
  };
}
