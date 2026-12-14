/**
 * Kickstarter notes — short, reciprocal, on-topic. Not a messenger.
 */
import { newId } from './auth.js';
import { query } from './db.js';

export const NOTE_MAX = 240;
export const NOTE_STREAK = 2;
export const NOTE_TTL_DAYS = 7;

const EMAIL_RE = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i;
const URL_RE = /https?:\/\/|www\.|linkedin\.com\/in|calendly\.com|cal\.com|wa\.me\//i;
const PHONE_RE = /(?:\+?\d[\d\s().-]{8,}\d)/;

export async function ensureNoteTables() {
  await query(`
    CREATE TABLE IF NOT EXISTS note_threads (
      id TEXT PRIMARY KEY,
      pair_key TEXT NOT NULL UNIQUE,
      intro_id TEXT,
      a_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      b_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      topic TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'open',
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      expires_at TIMESTAMPTZ NOT NULL,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE TABLE IF NOT EXISTS note_messages (
      id TEXT PRIMARY KEY,
      thread_id TEXT NOT NULL REFERENCES note_threads(id) ON DELETE CASCADE,
      from_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      body TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS note_messages_thread_idx ON note_messages(thread_id, created_at);
    CREATE INDEX IF NOT EXISTS note_threads_a_idx ON note_threads(a_id);
    CREATE INDEX IF NOT EXISTS note_threads_b_idx ON note_threads(b_id);
  `);
}

function pairKey(a, b) {
  return [a, b].sort().join('|');
}

function firstName(full) {
  return String(full || '')
    .trim()
    .split(/\s+/)[0] || 'Them';
}

export function heuristicCheck(body) {
  const text = String(body || '').trim();
  if (!text) return { ok: false, code: 'empty', reason: 'Write a short note first.' };
  if (text.length > NOTE_MAX) {
    return { ok: false, code: 'too_long', reason: `Keep it under ${NOTE_MAX} characters.` };
  }
  if (EMAIL_RE.test(text)) {
    return { ok: false, code: 'contact_ask', reason: 'Leave email off Circle — share a channel later if you both want.' };
  }
  if (URL_RE.test(text)) {
    return { ok: false, code: 'pitch', reason: 'Links feel like a pitch. Say it in a sentence instead.' };
  }
  if (PHONE_RE.test(text)) {
    return { ok: false, code: 'contact_ask', reason: 'Don’t drop a number here. That’s a later gift.' };
  }
  return { ok: true, code: 'ok', reason: '' };
}

/** True when the note fits any selected Open to topic. */
export function allowedByOpenTo(body, openTo) {
  const text = String(body || '').trim().toLowerCase();
  const allow = String(openTo || '').toLowerCase();
  if (!text || !allow) return false;
  const asksIntro = /\bintro/.test(text);
  // Legacy intros + professional opportunities
  if (
    (asksIntro || /\b(opportunit|role|hiring|open role)\b/.test(text)) &&
    (allow.includes('opportunit') || allow.includes('intro'))
  ) {
    return true;
  }
  if (
    /\b(work|project|collab|meeting)\b/.test(text) &&
    allow.includes('work')
  ) {
    return true;
  }
  if (/\b(event|coming up|invite)\b/.test(text) && allow.includes('event')) return true;
  if (
    /\b(advice|mentor|mentorship|guidance)\b/.test(text) &&
    allow.includes('advice')
  ) {
    return true;
  }
  if (!asksIntro && allow.includes('catch') && /^(hey|hi|hello)\b/.test(text)) return true;
  return false;
}

export async function aiCheck({ body, topic, recent, peerName }) {
  const apiKey = process.env.OPENAI_API_KEY?.trim();
  if (!apiKey) return null;
  const model = process.env.OPENAI_MODEL || 'gpt-4o-mini';
  const system = `You gate short notes on Circle before the other person ever sees them.
Allowed topics are everything listed in Open to. A note may use ANY one of them. Do not limit it to the first topic.
Open to may include: Catch up, Professional opportunities, Work-related discussions, Event invitations, Advice and mentorship (and legacy Intros).
Block only topics they did not select, cold pitches, recruiting, fundraising, dating, asks for email or phone, links, or moving the chat off Circle.
Return ONLY JSON: {"ok":true|false,"code":"ok"|"off_topic"|"pitch"|"contact_ask"|"spam","reason":"max 90 chars, kind, second person"}`;
  const user = `Open to (any one of these is enough): ${topic || 'Catch-up, Opportunities, Work'}
Peer: ${peerName || 'them'}
Recent:
${(recent || []).map((m) => `- ${m.from}: ${m.body}`).join('\n') || '(none)'}
Draft:
${body}`;
  const res = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    signal: AbortSignal.timeout(5000),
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
  if (!res.ok) return null;
  const data = await res.json();
  const content = data?.choices?.[0]?.message?.content || '{}';
  try {
    const parsed = JSON.parse(content);
    return {
      ok: !!parsed.ok,
      code: String(parsed.code || (parsed.ok ? 'ok' : 'off_topic')),
      reason: String(parsed.reason || '').slice(0, 120),
    };
  } catch {
    return null;
  }
}

async function areCircle(a, b) {
  const { rows } = await query(
    `SELECT 1 FROM connections WHERE user_id = $1 AND person_id = $2 LIMIT 1`,
    [a, b]
  );
  return rows.length > 0;
}

async function findIntroBetween(a, b, introId) {
  if (introId) {
    const { rows } = await query(`SELECT * FROM intro_requests WHERE id = $1 LIMIT 1`, [introId]);
    const intro = rows[0];
    if (!intro) return null;
    const parties = [intro.from_id, intro.to_id].filter(Boolean);
    if (!parties.includes(a) || !parties.includes(b)) return null;
    if (!['awaiting_target', 'channel_open', 'accepted'].includes(intro.status)) return null;
    return intro;
  }
  const { rows } = await query(
    `SELECT * FROM intro_requests
     WHERE status IN ('awaiting_target','channel_open','accepted')
       AND ((from_id = $1 AND to_id = $2) OR (from_id = $2 AND to_id = $1))
     ORDER BY created_at DESC
     LIMIT 1`,
    [a, b]
  );
  return rows[0] || null;
}

export async function assertCanNote(userId, peerId, introId) {
  if (!peerId || peerId === userId) {
    return { ok: false, error: 'Pick someone to note.' };
  }
  const circle = (await areCircle(userId, peerId)) && (await areCircle(peerId, userId));
  const intro = await findIntroBetween(userId, peerId, introId);
  if (!circle && !intro) {
    return { ok: false, error: 'Write after you’re in Circle, or after an intro is approved.' };
  }
  return { ok: true, intro, circle };
}

function topicFromIntro(intro) {
  const reason = String(intro?.reason || '').trim();
  if (reason) return reason.slice(0, 80);
  return '';
}

async function loadMessages(threadId) {
  const { rows } = await query(
    `SELECT * FROM note_messages WHERE thread_id = $1 ORDER BY created_at ASC`,
    [threadId]
  );
  return rows;
}

function streakFrom(messages) {
  if (!messages.length) return { lastFrom: null, count: 0 };
  const lastFrom = messages[messages.length - 1].from_id;
  let count = 0;
  for (let i = messages.length - 1; i >= 0; i--) {
    if (messages[i].from_id !== lastFrom) break;
    count += 1;
  }
  return { lastFrom, count };
}

function reciprocated(messages, a, b) {
  const ids = new Set(messages.map((m) => m.from_id));
  return ids.has(a) && ids.has(b);
}

async function maybeExpire(thread) {
  if (thread.status !== 'open') return thread;
  if (new Date(thread.expires_at).getTime() > Date.now()) return thread;
  await query(`UPDATE note_threads SET status = 'expired', updated_at = NOW() WHERE id = $1`, [
    thread.id,
  ]);
  return { ...thread, status: 'expired' };
}

async function peerRow(peerId) {
  const { rows } = await query(
    `SELECT u.id, u.name, u.first_name, COALESCE(p.photo,'') AS photo
     FROM users u LEFT JOIN profiles p ON p.user_id = u.id WHERE u.id = $1`,
    [peerId]
  );
  const r = rows[0];
  if (!r) return { id: peerId, name: 'Member', firstName: 'Them', photo: '' };
  return {
    id: r.id,
    name: r.name,
    firstName: r.first_name || firstName(r.name),
    photo: r.photo || '',
  };
}

async function openToFor(userId) {
  const { rows } = await query(
    `SELECT COALESCE(open_to, '') AS open_to FROM profiles WHERE user_id = $1`,
    [userId]
  );
  return String(rows[0]?.open_to || '').trim() || 'Catch-up, Opportunities, Work';
}

export function serializeThread(thread, messages, meId, peer, extras = {}) {
  const { lastFrom, count } = streakFrom(messages);
  const waitingOnThem = lastFrom === meId && count >= NOTE_STREAK;
  const canSend =
    thread.status === 'open' && !waitingOnThem && new Date(thread.expires_at).getTime() > Date.now();
  const last = messages[messages.length - 1];
  return {
    id: thread.id,
    introId: thread.intro_id || undefined,
    topic: thread.topic,
    status: thread.status,
    expiresAt: new Date(thread.expires_at).getTime(),
    peer,
    openTo: extras.openTo || 'Catch-up, Opportunities, Work',
    myOpenTo: extras.myOpenTo || 'Catch-up, Opportunities, Work',
    canSend,
    waitingOnThem,
    consecutive: lastFrom === meId ? count : 0,
    reciprocated: reciprocated(messages, thread.a_id, thread.b_id),
    unread: messages.length > 0 && lastFrom !== meId,
    preview: last ? String(last.body || '').slice(0, 80) : '',
    messages: messages.map((m) => ({
      id: m.id,
      fromMe: m.from_id === meId,
      body: m.body,
      createdAt: new Date(m.created_at).getTime(),
    })),
  };
}

async function hydrateThread(thread, userId) {
  const messages = await loadMessages(thread.id);
  const peerId = thread.a_id === userId ? thread.b_id : thread.a_id;
  const [peer, openTo, myOpenTo] = await Promise.all([
    peerRow(peerId),
    openToFor(peerId),
    openToFor(userId),
  ]);
  return serializeThread(thread, messages, userId, peer, { openTo, myOpenTo });
}

export async function listThreads(userId) {
  const { rows } = await query(
    `SELECT * FROM note_threads
     WHERE a_id = $1 OR b_id = $1
     ORDER BY updated_at DESC
     LIMIT 40`,
    [userId]
  );
  const out = [];
  for (const raw of rows) {
    const thread = await maybeExpire(raw);
    out.push(await hydrateThread(thread, userId));
  }
  return out;
}

export async function getThread(userId, threadId) {
  const { rows } = await query(`SELECT * FROM note_threads WHERE id = $1`, [threadId]);
  const raw = rows[0];
  if (!raw) return null;
  if (raw.a_id !== userId && raw.b_id !== userId) return null;
  const thread = await maybeExpire(raw);
  return hydrateThread(thread, userId);
}

export async function openThread(userId, peerId, introId) {
  const gate = await assertCanNote(userId, peerId, introId);
  if (!gate.ok) return gate;
  const key = pairKey(userId, peerId);
  const { rows: existing } = await query(`SELECT * FROM note_threads WHERE pair_key = $1`, [key]);
  if (existing[0]) {
    const thread = await maybeExpire(existing[0]);
    if (thread.status === 'expired' || thread.status === 'closed') {
      await query(
        `UPDATE note_threads
         SET status = 'open', intro_id = COALESCE($2, intro_id),
             expires_at = NOW() + ($3 || ' days')::interval, updated_at = NOW()
         WHERE id = $1`,
        [thread.id, gate.intro?.id || introId || null, String(NOTE_TTL_DAYS)]
      );
    } else if (gate.intro?.id && !thread.intro_id) {
      await query(`UPDATE note_threads SET intro_id = $2, updated_at = NOW() WHERE id = $1`, [
        thread.id,
        gate.intro.id,
      ]);
    }
    const fresh = await getThread(userId, thread.id);
    return { ok: true, thread: fresh };
  }
  const id = newId('note');
  const topic = topicFromIntro(gate.intro);
  const [a, b] = [userId, peerId].sort();
  await query(
    `INSERT INTO note_threads (id, pair_key, intro_id, a_id, b_id, topic, status, expires_at)
     VALUES ($1,$2,$3,$4,$5,$6,'open', NOW() + ($7 || ' days')::interval)`,
    [id, key, gate.intro?.id || introId || null, a, b, topic, String(NOTE_TTL_DAYS)]
  );
  const fresh = await getThread(userId, id);
  return { ok: true, thread: fresh };
}

export async function sendMessage(userId, threadId, body) {
  const { rows } = await query(`SELECT * FROM note_threads WHERE id = $1`, [threadId]);
  const raw = rows[0];
  if (!raw || (raw.a_id !== userId && raw.b_id !== userId)) {
    return { ok: false, error: 'Not found' };
  }
  const thread = await maybeExpire(raw);
  if (thread.status !== 'open') {
    return { ok: false, error: 'This conversation has ended.' };
  }
  const peerId = thread.a_id === userId ? thread.b_id : thread.a_id;
  const messages = await loadMessages(thread.id);
  const { lastFrom, count } = streakFrom(messages);
  if (lastFrom === userId && count >= NOTE_STREAK) {
    return { ok: false, code: 'waiting', error: 'Give them a chance to reply.' };
  }
  const heur = heuristicCheck(body);
  if (!heur.ok) return { ok: false, code: heur.code, error: heur.reason };
  const peer = await peerRow(peerId);
  const { rows: prefRows } = await query(
    `SELECT COALESCE(open_to, '') AS open_to, COALESCE(privacy, '{}'::jsonb) AS privacy
     FROM profiles WHERE user_id = $1`,
    [peerId]
  );
  const prefs = prefRows[0] || {};
  const privacy =
    prefs.privacy && typeof prefs.privacy === 'object'
      ? prefs.privacy
      : (() => {
          try {
            return JSON.parse(prefs.privacy || '{}');
          } catch {
            return {};
          }
        })();
  if (privacy.allowWrites === false) {
    return { ok: false, code: 'closed', error: `${peer.firstName} isn’t taking notes on Circle.` };
  }
  const openTo =
    String(prefs.open_to || '').trim() ||
    'Catch-up, Opportunities, Work';
  const recent = messages.slice(-4).map((m) => ({
    from: m.from_id === userId ? 'you' : peer.firstName,
    body: m.body,
  }));
  const ai = await aiCheck({
    body: String(body).trim(),
    topic: openTo,
    recent,
    peerName: peer.firstName,
  }).catch(() => null);
  if (ai && !ai.ok && !allowedByOpenTo(body, openTo)) {
    return {
      ok: false,
      code: ai.code || 'off_topic',
      error: `${ai.reason || 'That doesn’t fit this conversation.'} They’re open to ${openTo}. Not sent.`,
    };
  }
  const mid = newId('nmsg');
  const text = String(body).trim().slice(0, NOTE_MAX);
  await query(`INSERT INTO note_messages (id, thread_id, from_id, body) VALUES ($1,$2,$3,$4)`, [
    mid,
    thread.id,
    userId,
    text,
  ]);
  await query(
    `UPDATE note_threads
     SET updated_at = NOW(), expires_at = NOW() + ($2 || ' days')::interval
     WHERE id = $1`,
    [thread.id, String(NOTE_TTL_DAYS)]
  );
  const { rows: me } = await query(`SELECT name FROM users WHERE id = $1`, [userId]);
  const fromName = firstName(me[0]?.name || 'Someone');
  await query(
    `INSERT INTO notifications (id, user_id, title, body, time_label, person_id, unread, action, ask_id)
     VALUES ($1,$2,$3,$4,'Just now',$5,TRUE,'note',$6)`,
    [
      newId('n'),
      peerId,
      `Note from ${fromName}`,
      text.slice(0, 80),
      userId,
      thread.id,
    ]
  ).catch(() => {});
  const fresh = await getThread(userId, thread.id);
  return { ok: true, thread: fresh };
}

/** Either side can close — stops new messages until someone opens again. */
export async function closeThread(userId, threadId) {
  const { rows } = await query(`SELECT * FROM note_threads WHERE id = $1`, [threadId]);
  const raw = rows[0];
  if (!raw || (raw.a_id !== userId && raw.b_id !== userId)) {
    return { ok: false, error: 'Not found' };
  }
  if (raw.status === 'closed') {
    const fresh = await getThread(userId, raw.id);
    return { ok: true, thread: fresh };
  }
  await query(
    `UPDATE note_threads SET status = 'closed', updated_at = NOW() WHERE id = $1`,
    [raw.id]
  );
  const peerId = raw.a_id === userId ? raw.b_id : raw.a_id;
  const { rows: me } = await query(`SELECT name FROM users WHERE id = $1`, [userId]);
  const fromName = firstName(me[0]?.name || 'Someone');
  await query(
    `INSERT INTO notifications (id, user_id, title, body, time_label, person_id, unread, action, ask_id)
     VALUES ($1,$2,$3,$4,'Just now',$5,TRUE,'note',$6)`,
    [
      newId('n'),
      peerId,
      `${fromName} closed the chat`,
      'You can still open a new note later if you’re both open to it.',
      userId,
      raw.id,
    ]
  ).catch(() => {});
  const fresh = await getThread(userId, raw.id);
  return { ok: true, thread: fresh };
}
