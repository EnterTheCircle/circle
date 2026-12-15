/**
 * In-app bug reports → founder Ops queue + investigate agent.
 */
import { newId } from './auth.js';
import { query } from './db.js';

export const BUG_BODY_MAX = 800;
export const BUG_TITLE_MAX = 120;

export async function ensureBugTables() {
  await query(`
    CREATE TABLE IF NOT EXISTS app_bug_reports (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      title TEXT NOT NULL DEFAULT '',
      body TEXT NOT NULL,
      screen TEXT NOT NULL DEFAULT '',
      platform TEXT NOT NULL DEFAULT '',
      app_version TEXT NOT NULL DEFAULT '',
      build_id TEXT NOT NULL DEFAULT '',
      device_meta JSONB NOT NULL DEFAULT '{}'::jsonb,
      status TEXT NOT NULL DEFAULT 'open',
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      agent_verdict TEXT,
      agent_reason TEXT NOT NULL DEFAULT '',
      agent_area TEXT NOT NULL DEFAULT '',
      agent_repro TEXT NOT NULL DEFAULT '',
      agent_suggested_fix TEXT NOT NULL DEFAULT '',
      agent_confidence REAL,
      agent_reviewed_at TIMESTAMPTZ,
      founder_decision TEXT,
      founder_note TEXT NOT NULL DEFAULT '',
      founder_decided_at TIMESTAMPTZ
    );
    CREATE INDEX IF NOT EXISTS app_bug_reports_status_idx
      ON app_bug_reports(status, created_at DESC);
  `);
}

function serializeBug(r) {
  return {
    id: r.id,
    userId: r.user_id,
    reporterName: r.reporter_name || 'Member',
    title: r.title || '',
    body: r.body,
    screen: r.screen || '',
    platform: r.platform || '',
    appVersion: r.app_version || '',
    buildId: r.build_id || '',
    deviceMeta:
      r.device_meta && typeof r.device_meta === 'object'
        ? r.device_meta
        : (() => {
            try {
              return JSON.parse(r.device_meta || '{}');
            } catch {
              return {};
            }
          })(),
    status: r.status,
    createdAt: new Date(r.created_at).getTime(),
    agentVerdict: r.agent_verdict || null,
    agentReason: r.agent_reason || '',
    agentArea: r.agent_area || '',
    agentRepro: r.agent_repro || '',
    agentSuggestedFix: r.agent_suggested_fix || '',
    agentConfidence:
      r.agent_confidence == null ? null : Number(r.agent_confidence),
    agentReviewedAt: r.agent_reviewed_at
      ? new Date(r.agent_reviewed_at).getTime()
      : null,
    founderDecision: r.founder_decision || null,
    founderNote: r.founder_note || '',
    founderDecidedAt: r.founder_decided_at
      ? new Date(r.founder_decided_at).getTime()
      : null,
  };
}

/** Member files a bug from Profile. */
export async function submitBugReport(
  userId,
  { title, body, screen, platform, appVersion, buildId, deviceMeta } = {}
) {
  const text = String(body || '').trim().slice(0, BUG_BODY_MAX);
  if (text.length < 8) {
    return { ok: false, error: 'Tell us a bit more about what went wrong.' };
  }
  const id = newId('bug');
  await query(
    `INSERT INTO app_bug_reports
       (id, user_id, title, body, screen, platform, app_version, build_id, device_meta, status)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb,'open')`,
    [
      id,
      userId,
      String(title || '').trim().slice(0, BUG_TITLE_MAX),
      text,
      String(screen || '').trim().slice(0, 120),
      String(platform || '').trim().slice(0, 40),
      String(appVersion || '').trim().slice(0, 40),
      String(buildId || '').trim().slice(0, 80),
      JSON.stringify(deviceMeta && typeof deviceMeta === 'object' ? deviceMeta : {}),
    ]
  );
  void agentInvestigateBug(id).catch((err) => console.warn('bug agent', err));
  return { ok: true, id };
}

/**
 * Investigate agent: is this a real product bug?
 * Verdicts: real_bug | not_a_bug | needs_info
 */
export async function agentInvestigateBug(reportId) {
  const { rows } = await query(`SELECT * FROM app_bug_reports WHERE id = $1`, [reportId]);
  const report = rows[0];
  if (!report) return { ok: false, error: 'Not found' };

  let verdict = 'needs_info';
  let reason = '';
  let area = '';
  let repro = '';
  let suggestedFix = '';
  let confidence = 0.4;

  const apiKey = process.env.OPENAI_API_KEY?.trim();
  if (apiKey) {
    const model = process.env.OPENAI_MODEL || 'gpt-4o-mini';
    const system = `You triage bug reports for Circle (MyCircle), a warm intro + Pulse chat mobile app (Expo/React Native + Node API).
Decide if this is a real product bug, not a bug (user confusion, expected behavior, feature request), or needs more info.
Return ONLY JSON:
{
  "verdict":"real_bug"|"not_a_bug"|"needs_info",
  "reason":"max 160 chars",
  "area":"pulse|intros|orbit|profile|auth|api|ops|other",
  "repro":"max 200 chars steps if clear, else empty",
  "suggestedFix":"max 220 chars concrete next step for an engineer",
  "confidence":0-1
}`;
    const user = `Title: ${report.title || '(none)'}
Screen: ${report.screen || '—'}
Platform: ${report.platform || '—'}
App version: ${report.app_version || '—'}
Build: ${report.build_id || '—'}
Device: ${JSON.stringify(report.device_meta || {})}
Report:
${report.body}`;
    try {
      const res = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        signal: AbortSignal.timeout(12000),
        body: JSON.stringify({
          model,
          temperature: 0,
          response_format: { type: 'json_object' },
          messages: [
            { role: 'system', content: system },
            { role: 'user', content: user },
          ],
        }),
      });
      if (res.ok) {
        const data = await res.json();
        const parsed = JSON.parse(data?.choices?.[0]?.message?.content || '{}');
        const v = String(parsed.verdict || '').toLowerCase();
        if (v === 'real_bug' || v === 'not_a_bug' || v === 'needs_info') verdict = v;
        reason = String(parsed.reason || '').slice(0, 180);
        area = String(parsed.area || '').slice(0, 40);
        repro = String(parsed.repro || '').slice(0, 220);
        suggestedFix = String(parsed.suggestedFix || '').slice(0, 240);
        const c = Number(parsed.confidence);
        if (Number.isFinite(c)) confidence = Math.min(1, Math.max(0, c));
      }
    } catch {
      /* heuristic fallback below */
    }
  }

  if (!reason) {
    const text = String(report.body || '').toLowerCase();
    if (/\b(crash|frozen|won't send|cant send|can't send|broken|error|bug|not working|blank screen)\b/.test(text)) {
      verdict = 'real_bug';
      reason = 'Sounds like a broken flow — needs eng eyes.';
      area = 'other';
      suggestedFix = 'Reproduce on device, check API logs, patch + Manual Deploy / OTA.';
      confidence = 0.55;
    } else if (/\b(how do i|where is|feature request|wish|please add|can you add)\b/.test(text)) {
      verdict = 'not_a_bug';
      reason = 'Reads like a question or feature ask, not a defect.';
      area = 'other';
      confidence = 0.6;
    } else {
      verdict = 'needs_info';
      reason = 'Not enough detail to classify — ask for steps + screenshot.';
      confidence = 0.45;
    }
  }

  await query(
    `UPDATE app_bug_reports
     SET agent_verdict = $2,
         agent_reason = $3,
         agent_area = $4,
         agent_repro = $5,
         agent_suggested_fix = $6,
         agent_confidence = $7,
         agent_reviewed_at = NOW()
     WHERE id = $1`,
    [reportId, verdict, reason, area, repro, suggestedFix, confidence]
  );
  return { ok: true, verdict, reason, area, repro, suggestedFix, confidence };
}

export async function listBugReports({ status } = {}) {
  const filter =
    status === 'open'
      ? `WHERE r.status = 'open'`
      : status === 'queued'
        ? `WHERE r.status = 'queued_fix'`
        : status === 'decided'
          ? `WHERE r.founder_decision IS NOT NULL`
          : '';
  const { rows } = await query(
    `SELECT r.*, COALESCE(u.name, 'Member') AS reporter_name
     FROM app_bug_reports r
     LEFT JOIN users u ON u.id = r.user_id
     ${filter}
     ORDER BY r.created_at DESC
     LIMIT 80`
  );
  return rows.map(serializeBug);
}

/** Queue a confirmed bug for fix (does not auto-patch or redeploy). */
export async function queueBugFix(reportId, { note } = {}) {
  const { rows } = await query(`SELECT * FROM app_bug_reports WHERE id = $1`, [reportId]);
  if (!rows[0]) return { ok: false, error: 'Not found' };
  let report = rows[0];
  if (!report.agent_verdict) {
    const reviewed = await agentInvestigateBug(reportId);
    if (!reviewed.ok) return reviewed;
    const fresh = await query(`SELECT * FROM app_bug_reports WHERE id = $1`, [reportId]);
    report = fresh.rows[0];
  }
  if (report.agent_verdict === 'not_a_bug') {
    return {
      ok: false,
      error: 'Agent says this is not a bug. Mark “Not a bug” or re-investigate first.',
    };
  }
  await query(
    `UPDATE app_bug_reports
     SET status = 'queued_fix',
         founder_note = CASE WHEN $2 = '' THEN founder_note ELSE $2 END
     WHERE id = $1`,
    [reportId, String(note || '').trim().slice(0, 240)]
  );
  const { rows: out } = await query(
    `SELECT r.*, COALESCE(u.name, 'Member') AS reporter_name
     FROM app_bug_reports r
     LEFT JOIN users u ON u.id = r.user_id
     WHERE r.id = $1`,
    [reportId]
  );
  return { ok: true, report: serializeBug(out[0]) };
}

/** Founder final: fixed | wontfix | needs_info */
export async function decideBugReport(reportId, { decision, note } = {}) {
  const d = String(decision || '').toLowerCase();
  if (d !== 'fixed' && d !== 'wontfix' && d !== 'needs_info') {
    return { ok: false, error: 'Decision must be fixed, wontfix, or needs_info.' };
  }
  const status =
    d === 'fixed' ? 'fixed' : d === 'wontfix' ? 'wontfix' : 'needs_info';
  const { rows } = await query(`SELECT id FROM app_bug_reports WHERE id = $1`, [reportId]);
  if (!rows[0]) return { ok: false, error: 'Not found' };
  await query(
    `UPDATE app_bug_reports
     SET founder_decision = $2,
         founder_note = $3,
         founder_decided_at = NOW(),
         status = $4
     WHERE id = $1`,
    [reportId, d, String(note || '').slice(0, 240), status]
  );
  const { rows: fresh } = await query(
    `SELECT r.*, COALESCE(u.name, 'Member') AS reporter_name
     FROM app_bug_reports r
     LEFT JOIN users u ON u.id = r.user_id
     WHERE r.id = $1`,
    [reportId]
  );
  return { ok: true, report: serializeBug(fresh[0]) };
}

export async function bugKpis() {
  const [open, queued, fixed, all] = await Promise.all([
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
    bugsOpen: open.rows[0]?.n || 0,
    bugsQueued: queued.rows[0]?.n || 0,
    bugsFixed: fixed.rows[0]?.n || 0,
    bugsAll: all.rows[0]?.n || 0,
  };
}
