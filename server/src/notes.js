/**
 * Kickstarter notes — short, reciprocal, on-topic. Not a messenger.
 */
import { newId } from './auth.js';
import { query } from './db.js';
import { insertNotification } from './people.js';

export const NOTE_MAX = 300;
export const NOTE_STREAK = 2;
/** Auto-end chats with no activity for this many days. */
export const NOTE_TTL_DAYS = 5;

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
    CREATE TABLE IF NOT EXISTS note_gate_reports (
      id TEXT PRIMARY KEY,
      thread_id TEXT REFERENCES note_threads(id) ON DELETE SET NULL,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      peer_id TEXT,
      body TEXT NOT NULL,
      code TEXT NOT NULL DEFAULT '',
      reason TEXT NOT NULL DEFAULT '',
      open_to TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'open',
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS note_messages_thread_idx ON note_messages(thread_id, created_at);
    CREATE INDEX IF NOT EXISTS note_threads_a_idx ON note_threads(a_id);
    CREATE INDEX IF NOT EXISTS note_threads_b_idx ON note_threads(b_id);
    CREATE INDEX IF NOT EXISTS note_gate_reports_status_idx ON note_gate_reports(status, created_at DESC);
  `);
  // Agent + founder review columns (safe to re-run).
  await query(`
    ALTER TABLE note_gate_reports ADD COLUMN IF NOT EXISTS agent_verdict TEXT;
    ALTER TABLE note_gate_reports ADD COLUMN IF NOT EXISTS agent_reason TEXT NOT NULL DEFAULT '';
    ALTER TABLE note_gate_reports ADD COLUMN IF NOT EXISTS agent_confidence REAL;
    ALTER TABLE note_gate_reports ADD COLUMN IF NOT EXISTS agent_reviewed_at TIMESTAMPTZ;
    ALTER TABLE note_gate_reports ADD COLUMN IF NOT EXISTS founder_decision TEXT;
    ALTER TABLE note_gate_reports ADD COLUMN IF NOT EXISTS founder_note TEXT NOT NULL DEFAULT '';
    ALTER TABLE note_gate_reports ADD COLUMN IF NOT EXISTS founder_decided_at TIMESTAMPTZ;
  `).catch(() => {});
  // Per-chat topic prefs (seeded from each user's profile Open to).
  await query(`
    ALTER TABLE note_threads ADD COLUMN IF NOT EXISTS a_open_to TEXT NOT NULL DEFAULT '';
    ALTER TABLE note_threads ADD COLUMN IF NOT EXISTS b_open_to TEXT NOT NULL DEFAULT '';
  `).catch(() => {});
}

function pairKey(a, b) {
  return [a, b].sort().join('|');
}

function firstName(full) {
  return String(full || '')
    .trim()
    .split(/\s+/)[0] || 'Them';
}

/** Party / dating / nightlife — only OK when Events (or similar) is selected. */
const SOCIAL_OFFTOPIC =
  /\b(party|parties|rave|club|nightlife|hook\s*up|hookup|netflix and chill|dtf|down bad|booty|netflix\s*&\s*chill|one[\s-]?night|friends with benefits|fwb|tinder|hinge|bumble|dating|date me|wanna date|let'?s date|come over|come thru|come through|drinks tonight|get drinks|get wasted|get lit|smash|netflix)\b/i;

/** Always blocked — Pulse is text-only. */
const ATTACHMENT_BLOCK =
  /data:image\/|data:application\/|data:video\/|data:audio\/|file:\/\/|content:\/\/|blob:|!\[[^\]]*\]\([^)]+\)|\[attachment\]|\b(sent\s+an?\s+)?attachment\b|\b(photo|image|video|file|document)\s+attached\b|\.(pdf|docx?|xlsx?|pptx?|zip|rar|7z|heic|mov|mp4|avi)(\b|$)/i;

const PROFANITY_BLOCK =
  /\b(fuck(?:ing|ed|er)?|shit(?:ty|hole)?|bitch(?:es|y)?|asshole|cunt|cock|dick|pussy|bastard|motherfuck(?:er|ing)?|nigg(?:a|er)|fag(?:got)?|retard(?:ed)?|whore|slut|rape(?:d|ist)?|suck\s*my|go\s*to\s*hell)\b/i;

/** Open floor — recipient allows any topic in this Pulse (no topic gate). */
export function isOpenFloor(openTo) {
  return /\bopen[\s-]?floor\b/i.test(String(openTo || ''));
}

function looksLikeAttachment(text) {
  if (ATTACHMENT_BLOCK.test(text)) return true;
  if (/[A-Za-z0-9+/]{120,}={0,2}/.test(String(text).replace(/\s/g, ''))) return true;
  return false;
}

export function heuristicCheck(body, openTo) {
  const text = String(body || '').trim();
  if (!text) return { ok: false, code: 'empty', reason: 'Write a short Pulse first.' };
  if (text.length > NOTE_MAX) {
    return { ok: false, code: 'too_long', reason: `Keep it under ${NOTE_MAX} characters.` };
  }
  // Always on — even with Open floor.
  if (looksLikeAttachment(text)) {
    return {
      ok: false,
      code: 'attachment',
      reason: 'Pulse is text only for now — no attachments.',
    };
  }
  if (PROFANITY_BLOCK.test(text)) {
    return {
      ok: false,
      code: 'profanity',
      reason: 'Keep it respectful — that language isn’t allowed on Pulse.',
    };
  }
  // Open floor: after safety checks, skip topic / social blocks.
  if (isOpenFloor(openTo)) {
    return { ok: true, code: 'ok', reason: '' };
  }
  // Email, phone, LinkedIn, and personal links are allowed in Circle Pulse.
  // Hard-block party/dating when Events isn’t in Open to (Catch-up is not a loophole).
  const allow = String(openTo || '').toLowerCase();
  const eventsOpen = /\bevent/.test(allow);
  if (!eventsOpen && SOCIAL_OFFTOPIC.test(text)) {
    return {
      ok: false,
      code: 'off_topic',
      reason: 'That reads like a social / party invite — they’re not open to Events.',
    };
  }
  return { ok: true, code: 'ok', reason: '' };
}

/** Short clarifying questions that keep a Warm Pulse conversation moving. */
const NATURAL_FOLLOW_UP =
  /(?:^|[.!?]\s*)(what|how|why|where|when|who|which|do you|did you|are you|have you|can you|could you|would you|tell me|curious|interested)\b[\s\S]{0,160}$/i;

const BACKGROUND_OR_FIT =
  /\b(background|experience|resume|cv|career|path|journey|qualify|qualified|good fit|a fit|tell me about (you|yourself|your)|what('?s| is) your|how did you|walk me through)\b/i;

/** Soft keep-alive replies in a live thread (not a topic claim on their own). */
const CONVERSATIONAL_ACK =
  /^(thanks?(?:\s+so\s+much|\s+a\s+lot)?(?:\s+[A-Z][a-z]+)?|thank you(?:\s+so\s+much)?(?:\s+[A-Z][a-z]+)?|appreciate(?:\s+it)?|sounds?\s+(good|great|fun|perfect)|happy to(?:\s+\w+){0,6}|would love(?:\s+(?:that|to|it))?|looking forward(?:\s+to(?:\s+it)?)?|of course|absolutely|sure(?:\s+thing)?|perfect|got it|makes sense|works for me|count me in|interesting|glad(?:ly)?|wonderful|awesome|great|ok(?:ay)?|cool|noted|will do)[.!]*$/i;

/** Common first lines after someone opens a Pulse. */
const WARM_OPENER =
  /\b(thanks?(?:\s+you)?\s+for\s+(opening|taking|the\s+intro|connecting|reaching)|looking forward to connect|happy to connect|glad (we|to) connect|thanks for the intro)\b/i;

/** Contact / profile shares are allowed in Circle Pulse. */
const CONTACT_SHARE =
  /\b(linkedin|email|phone|my number|reach me|here'?s my|send (?:me |it |over |your )?(?:my )?resume|send (?:it|over)|share (?:your |my )?resume|resume|cv)\b/i;

/** Asking for / sharing a resume in Opportunities or Work is normal — not a cold pitch. */
const RESUME_OR_ROLE_ASK =
  /\b(resume|cv|background|experience|role|hiring|job|position|opening|opportunit|might be a fit|a fit|intro|send me your|share your)\b/i;

const OPPORTUNITY_TALK =
  /\b(opportunit|role|hiring|open role|recruit|job|position|opening|looking for|might be a fit|a fit|intro|team|fxsales|sales|desk|interview|hiring manager)\b/i;

const WORK_TALK =
  /\b(work|project|collab|meeting|work-related|deadline|ship|client|build|team|working on|product|sync|founders?)\b/i;

const ADVICE_TALK =
  /\b(advice|mentor|mentorship|guidance|quick question|could use|thoughts on|open to a quick|thoughts|what('?s| is) on your mind)\b/i;

const EVENT_TALK =
  /\b(event|coming up|invite|dinner|meetup|conference|hang|gather|rsvp|party|parties|drinks|count me in)\b/i;

const CATCH_TALK =
  /\b(catch(?:ing)?[\s-]*up|how are you|how'?s it going|been a while|long time|checking in|just catching|reconnect|touch base|been meaning to|would love that)\b/i;

/** True when the note fits any selected Open to topic. */
export function allowedByOpenTo(body, openTo) {
  const text = String(body || '').trim().toLowerCase();
  const allow = String(openTo || '').toLowerCase();
  if (!text || !allow) return false;
  const has = (...needles) => needles.some((n) => allow.includes(n));

  // Never count party/dating as Catch-up / Work / Opportunities / Advice.
  if (SOCIAL_OFFTOPIC.test(text) && !has('event')) return false;

  // Opportunities (+ legacy Intros)
  if (
    has('opportunit', 'intro') &&
    (OPPORTUNITY_TALK.test(text) || BACKGROUND_OR_FIT.test(text) || NATURAL_FOLLOW_UP.test(text))
  ) {
    return true;
  }
  // Work
  if (
    has('work') &&
    (WORK_TALK.test(text) || BACKGROUND_OR_FIT.test(text) || NATURAL_FOLLOW_UP.test(text))
  ) {
    return true;
  }
  // Events — hangouts / invites (party allowed only here)
  if (has('event') && EVENT_TALK.test(text)) {
    return true;
  }
  // Advice / mentorship
  if (
    has('advice', 'mentor') &&
    (ADVICE_TALK.test(text) || BACKGROUND_OR_FIT.test(text) || NATURAL_FOLLOW_UP.test(text))
  ) {
    return true;
  }
  // Catch-up — real catch-up language, greeting, or warm ack
  if (has('catch')) {
    const shortGreeting = /^(hey|hi|hello|howdy|yo)([,.!]|\s+(there|friend))?[!.?\s]*$/i.test(
      text
    );
    const greetingCheckIn =
      /^(h+|hey|hi|hello|howdy)\b[\s,.!]*\b(how are you|how'?s it going|how have you been)\b[.?!]*$/i.test(
        text
      );
    if (
      CATCH_TALK.test(text) ||
      shortGreeting ||
      greetingCheckIn ||
      CONVERSATIONAL_ACK.test(text) ||
      WARM_OPENER.test(text)
    ) {
      return true;
    }
  }
  // Warm openers when any normal topic is open (typical after Open Pulse).
  if (has('opportunit', 'intro', 'work', 'advice', 'mentor', 'catch', 'event') && WARM_OPENER.test(text)) {
    return true;
  }
  // Resume / LinkedIn / contact share — professional topics only (not Catch-up-only recruiting).
  if (has('opportunit', 'intro', 'work', 'advice', 'mentor') && CONTACT_SHARE.test(text)) {
    return true;
  }
  return false;
}

function priorHad(recent, pattern) {
  const prior = recent.map((m) => String(m?.body || '')).join(' ');
  return pattern.test(prior);
}

/**
 * Once a Pulse thread already has messages, allow short natural follow-ups
 * that continue the conversation — as long as they aren't party/spam.
 */
export function allowedAsThreadFollowUp(body, openTo, recent) {
  if (!Array.isArray(recent) || recent.length === 0) return false;
  const text = String(body || '').trim();
  if (!text || text.length > 180) return false;
  const allow = String(openTo || '').toLowerCase();
  if (SOCIAL_OFFTOPIC.test(text) && !/\bevent/.test(allow)) return false;
  if (!/\b(opportunit|intro|work|advice|mentor|catch|event)/.test(allow)) return false;

  const has = (...needles) => needles.some((n) => allow.includes(n));
  const proOpen = has('opportunit', 'intro', 'work', 'advice', 'mentor');
  const catchOpen = has('catch');
  const eventOpen = has('event');

  // Soft acks always OK once a thread is live (keeps Pulse feeling human).
  if (CONVERSATIONAL_ACK.test(text)) return true;

  // Catch-up-only: warm keep-alives, not opportunity/work pitches.
  if (catchOpen && !proOpen && !eventOpen) {
    return CATCH_TALK.test(text) || NATURAL_FOLLOW_UP.test(text);
  }

  // Professional topics open — clarifying Qs + background, or continue prior topic.
  if (proOpen) {
    if (BACKGROUND_OR_FIT.test(text) || NATURAL_FOLLOW_UP.test(text)) return true;
    if (
      priorHad(
        recent,
        /\b(role|job|hiring|opportunit|team|work|project|fit|background|experience|advice|desk|interview|product)\b/i
      ) &&
      text.length <= 160
    ) {
      // Don't let a role pitch sneak into a catch-heavy thread unless Opportunities/Work open
      // (already gated by proOpen).
      return true;
    }
  }

  // Events thread keep-alive
  if (eventOpen && (EVENT_TALK.test(text) || priorHad(recent, EVENT_TALK))) {
    return true;
  }

  return false;
}

function offTopicError(peerName, openTo) {
  const who = String(peerName || '').trim() || 'They';
  const open = String(openTo || '').trim() || 'Catch-up, Opportunities, Work';
  return `${who} is open to ${open}, and we believe this message sits outside those topics, so it wasn’t sent.`;
}

function pitchSpamError(peerName, openTo, ai) {
  const who = String(peerName || '').trim() || 'They';
  const open = String(openTo || '').trim() || 'Catch-up, Opportunities, Work';
  return `${ai?.reason || 'That looks like spam.'} ${who} is open to ${open}, so it wasn’t sent.`;
}

/** Keyword / thread match — used as fast-path allow and as AI-timeout fallback. */
export function keywordTopicOk(body, openTo, recent = []) {
  const open = String(openTo || '').trim() || 'Catch-up, Opportunities, Work';
  return allowedByOpenTo(body, open) || allowedAsThreadFollowUp(body, open, recent);
}

/** Cheap spam-ish signals that should still hit the model even on keyword fast-path. */
const FORCE_AI_SCAN =
  /\b(crypto|bitcoin|nft|airdrop|fundrais|invest now|buy now|subscribe|click here|limited time|guaranteed returns|wire transfer)\b/i;

/**
 * Skip the model when keywords clearly allow and the draft isn’t spam-shaped.
 * Cuts latency/cost on the common path (greetings, role talk, resume, acks).
 */
export function canFastPathAllow(body, openTo, recent = []) {
  const open = String(openTo || '').trim() || 'Catch-up, Opportunities, Work';
  if (isOpenFloor(open)) return true;
  if (!keywordTopicOk(body, open, recent)) return false;
  if (FORCE_AI_SCAN.test(String(body || ''))) return false;
  return true;
}

function proTopicOpen(openTo) {
  return /opportunit|intro|work|advice|mentor/.test(String(openTo || '').toLowerCase());
}

function pitchException(body, openTo) {
  if (!proTopicOpen(openTo)) return false;
  const text = String(body || '');
  return RESUME_OR_ROLE_ASK.test(text) || CONTACT_SHARE.test(text);
}

/**
 * AI-first topic gate with keyword fast-path + fallback.
 *
 * Order:
 * 1) Hard safety (empty/length/attachments/profanity/party)
 * 2) Open floor → allow
 * 3) If AI says ok → allow (conversational pass)
 * 4) If AI says pitch/spam → block (resume/role/contact exceptions on pro topics)
 * 5) If AI says off_topic → allow only when keywords/thread clearly match
 * 6) If AI missing/timeout → keywords/thread decide
 */
export function gateNoteBody(body, openTo, ai = null, peerName = null, recent = []) {
  const open =
    String(openTo || '').trim() || 'Catch-up, Opportunities, Work';
  const heur = heuristicCheck(body, open);
  if (!heur.ok) {
    if (heur.code === 'off_topic') {
      return { ok: false, code: 'off_topic', error: offTopicError(peerName, open) };
    }
    return { ok: false, code: heur.code, error: heur.reason };
  }
  if (isOpenFloor(open)) {
    return { ok: true, code: 'ok', error: '' };
  }

  const keywordOk = keywordTopicOk(body, open, recent);
  const forceScan = FORCE_AI_SCAN.test(String(body || ''));

  // No model result — keyword fallback (but don't keyword-pass crypto/fundraising spam).
  if (!ai) {
    if (forceScan) {
      return {
        ok: false,
        code: 'spam',
        error: pitchSpamError(peerName, open, {
          reason: 'That looks like spam or solicitation.',
        }),
      };
    }
    return keywordOk
      ? { ok: true, code: 'ok', error: '' }
      : { ok: false, code: 'off_topic', error: offTopicError(peerName, open) };
  }

  // AI allows → pass (this is the conversational path).
  if (ai.ok) {
    return { ok: true, code: 'ok', error: '' };
  }

  const code = String(ai.code || 'off_topic').toLowerCase();

  // Hard spam / mass pitch — keywords cannot override (except resume/role on pro topics).
  if (code === 'pitch' || code === 'spam') {
    if (code === 'pitch' && pitchException(body, open)) {
      return { ok: true, code: 'ok', error: '' };
    }
    return {
      ok: false,
      code,
      error: pitchSpamError(peerName, open, ai),
    };
  }

  // Soft off_topic — keyword/thread match can still allow (model over-block).
  if (keywordOk) {
    return { ok: true, code: 'ok', error: '' };
  }
  return {
    ok: false,
    code: code || 'off_topic',
    error: offTopicError(peerName, open),
  };
}

/** Compact topic judge — short prompt, tight timeout, tiny max tokens. */
export async function aiCheck({ body, topic, recent, peerName }) {
  const apiKey = process.env.OPENAI_API_KEY?.trim();
  if (!apiKey) return null;
  const model = process.env.OPENAI_MODEL || 'gpt-4o-mini';
  const system = `Gate one short Circle Pulse note. Open to = allowed topics (ANY one is enough): Catch up, Professional opportunities, Work, Events, Advice.
ALLOW: greetings/catch-up; role/job/fit talk + resume/CV/background asks when Opportunities or Work is on; work/project questions; event invites only if Events on; advice questions; short acks ("thanks","sure","sounds good"); natural follow-ups that continue Recent; email/phone/LinkedIn shares.
BLOCK only: party/dating/nightlife when Events off; clear mass pitch / fundraising / crypto spam; notes that fit NONE of Open to.
Never mark resume/background/role questions as pitch when Opportunities or Work is selected.
JSON only: {"ok":true|false,"code":"ok"|"off_topic"|"pitch"|"spam","reason":"max 80 chars"}`;
  const recentLines = (recent || [])
    .slice(-4)
    .map((m) => `${m.from}: ${String(m.body || '').slice(0, 160)}`)
    .join('\n');
  const user = `Open to: ${topic || 'Catch-up, Opportunities, Work'}
Peer: ${peerName || 'them'}
Recent:
${recentLines || '(none)'}
Draft: ${String(body || '').slice(0, 300)}`;
  const res = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    signal: AbortSignal.timeout(3500),
    body: JSON.stringify({
      model,
      temperature: 0,
      max_tokens: 80,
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

/** Notes unlock only after both sides have an open channel — not mid-approval. */
const NOTE_INTRO_STATUSES = ['channel_open', 'accepted'];

async function findIntroBetween(a, b, introId) {
  if (introId) {
    const { rows } = await query(`SELECT * FROM intro_requests WHERE id = $1 LIMIT 1`, [introId]);
    const intro = rows[0];
    if (!intro) return null;
    const parties = [intro.from_id, intro.to_id].filter(Boolean);
    if (!parties.includes(a) || !parties.includes(b)) return null;
    if (!NOTE_INTRO_STATUSES.includes(intro.status)) return null;
    return intro;
  }
  const { rows } = await query(
    `SELECT * FROM intro_requests
     WHERE status = ANY($3::text[])
       AND ((from_id = $1 AND to_id = $2) OR (from_id = $2 AND to_id = $1))
     ORDER BY created_at DESC
     LIMIT 1`,
    [a, b, NOTE_INTRO_STATUSES]
  );
  return rows[0] || null;
}

export async function assertCanNote(userId, peerId, introId) {
  if (!peerId || peerId === userId) {
    return { ok: false, error: 'Pick someone to Pulse.' };
  }
  const circle = (await areCircle(userId, peerId)) && (await areCircle(peerId, userId));
  const intro = await findIntroBetween(userId, peerId, introId);
  if (!circle && !intro) {
    return { ok: false, error: 'Write after you’re in Circle, or after an intro opens a channel.' };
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
  const exp = new Date(thread.expires_at).getTime();
  const lastActive = new Date(thread.updated_at || thread.created_at).getTime();
  const idleMs = NOTE_TTL_DAYS * 24 * 60 * 60 * 1000;
  const inactive = Date.now() - lastActive >= idleMs;
  if (exp > Date.now() && !inactive) return thread;
  await query(`UPDATE note_threads SET status = 'expired', updated_at = NOW() WHERE id = $1`, [
    thread.id,
  ]);
  return { ...thread, status: 'expired' };
}

/** Bulk-close open chats idle for NOTE_TTL_DAYS (safe to call often). */
export async function expireInactiveThreads() {
  const { rowCount } = await query(
    `UPDATE note_threads
     SET status = 'expired', updated_at = NOW()
     WHERE status = 'open'
       AND (
         expires_at <= NOW()
         OR updated_at <= NOW() - ($1 || ' days')::interval
       )`,
    [String(NOTE_TTL_DAYS)]
  );
  return rowCount || 0;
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
    updatedAt: thread.updated_at ? new Date(thread.updated_at).getTime() : undefined,
    peer,
    openTo: extras.openTo || 'Catch-up, Opportunities, Work',
    myOpenTo: extras.myOpenTo || 'Catch-up, Opportunities, Work',
    canSend,
    waitingOnThem,
    relationshipEnded: false,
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

function threadOpenToFor(thread, userId, profileFallback) {
  const raw =
    thread.a_id === userId
      ? thread.a_open_to
      : thread.b_id === userId
        ? thread.b_open_to
        : '';
  return String(raw || '').trim() || profileFallback;
}

async function hydrateThread(thread, userId) {
  const messages = await loadMessages(thread.id);
  const peerId = thread.a_id === userId ? thread.b_id : thread.a_id;
  const [peer, profilePeer, profileMe, rel] = await Promise.all([
    peerRow(peerId),
    openToFor(peerId),
    openToFor(userId),
    assertCanNote(userId, peerId, thread.intro_id || undefined),
  ]);
  const openTo = threadOpenToFor(thread, peerId, profilePeer);
  const myOpenTo = threadOpenToFor(thread, userId, profileMe);
  const serialized = serializeThread(thread, messages, userId, peer, { openTo, myOpenTo });
  // History stays for former participants; sending requires a live Circle/intro link.
  if (!rel.ok) {
    serialized.canSend = false;
    serialized.waitingOnThem = false;
    serialized.relationshipEnded = true;
  }
  return serialized;
}

export async function listThreads(userId) {
  await expireInactiveThreads().catch(() => 0);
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
    // Closed: Direct Circle can reopen anytime. An intro Pulse needs a newer intro.
    if (thread.status === 'closed') {
      const reopenIntroId = gate.intro?.id || introId || null;
      const closedAt = thread.updated_at ? new Date(thread.updated_at).getTime() : 0;
      const introAt = gate.intro?.created_at ? new Date(gate.intro.created_at).getTime() : 0;
      const newerIntro = !!gate.intro && introAt > closedAt;
      if (!gate.circle && !newerIntro) {
        const fresh = await getThread(userId, thread.id);
        return {
          ok: false,
          code: 'closed',
          error: 'This Pulse was closed. Ask for a new intro if you want to talk again.',
          thread: fresh,
        };
      }
      await query(
        `UPDATE note_threads
         SET status = 'open', intro_id = COALESCE($2, intro_id),
             expires_at = NOW() + ($3 || ' days')::interval, updated_at = NOW()
         WHERE id = $1`,
        [thread.id, reopenIntroId, String(NOTE_TTL_DAYS)]
      );
    } else if (thread.status === 'expired') {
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
    // Seed per-chat Open to from profiles once (legacy rows / empty columns).
    if (!String(thread.a_open_to || '').trim() || !String(thread.b_open_to || '').trim()) {
      const [aOpen, bOpen] = await Promise.all([openToFor(thread.a_id), openToFor(thread.b_id)]);
      await query(
        `UPDATE note_threads
         SET a_open_to = CASE WHEN COALESCE(a_open_to, '') = '' THEN $2 ELSE a_open_to END,
             b_open_to = CASE WHEN COALESCE(b_open_to, '') = '' THEN $3 ELSE b_open_to END,
             updated_at = NOW()
         WHERE id = $1`,
        [thread.id, aOpen, bOpen]
      );
    }
    const fresh = await getThread(userId, thread.id);
    return { ok: true, thread: fresh };
  }
  const id = newId('note');
  const topic = topicFromIntro(gate.intro);
  const [a, b] = [userId, peerId].sort();
  const [aOpen, bOpen] = await Promise.all([openToFor(a), openToFor(b)]);
  try {
    await query(
      `INSERT INTO note_threads
         (id, pair_key, intro_id, a_id, b_id, topic, status, expires_at, a_open_to, b_open_to)
       VALUES ($1,$2,$3,$4,$5,$6,'open', NOW() + ($7 || ' days')::interval, $8, $9)`,
      [
        id,
        key,
        gate.intro?.id || introId || null,
        a,
        b,
        topic,
        String(NOTE_TTL_DAYS),
        aOpen,
        bOpen,
      ]
    );
  } catch (err) {
    // Parallel openThread races hit UNIQUE(pair_key) — reuse the winner (same closed rules).
    if (err && (err.code === '23505' || /unique|duplicate/i.test(String(err.message || '')))) {
      const { rows: raced } = await query(`SELECT * FROM note_threads WHERE pair_key = $1`, [key]);
      if (raced[0]) {
        return openThread(userId, peerId, introId);
      }
    }
    throw err;
  }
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
  // Re-check relationship on every send (don’t rely on an old open thread alone).
  const rel = await assertCanNote(userId, peerId, thread.intro_id || undefined);
  if (!rel.ok) {
    return { ok: false, code: 'no_access', error: rel.error };
  }
  const messages = await loadMessages(thread.id);
  const { lastFrom, count } = streakFrom(messages);
  if (lastFrom === userId && count >= NOTE_STREAK) {
    return { ok: false, code: 'waiting', error: 'Give them a chance to reply.' };
  }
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
    return { ok: false, code: 'closed', error: `${peer.firstName} isn’t taking Pulse on Circle.` };
  }
  // Per-chat topics for the recipient (fallback to their profile Open to).
  const profileOpen =
    String(prefs.open_to || '').trim() || 'Catch-up, Opportunities, Work';
  const openTo = threadOpenToFor(thread, peerId, profileOpen);
  const recent = messages.slice(-4).map((m) => ({
    from: m.from_id === userId ? 'you' : peer.firstName,
    body: m.body,
  }));
  const draft = String(body).trim();
  // Efficient path: Open floor or clear keyword allow → skip model.
  // Otherwise AI decides topic pass/fail; keywords remain the timeout fallback.
  const skipAi = isOpenFloor(openTo) || canFastPathAllow(draft, openTo, recent);
  const ai = skipAi
    ? null
    : await aiCheck({
        body: draft,
        topic: openTo,
        recent,
        peerName: peer.firstName,
      }).catch(() => null);
  const gated = gateNoteBody(body, openTo, ai, peer.firstName, recent);
  if (!gated.ok) {
    return { ok: false, code: gated.code, error: gated.error };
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
  try {
    await insertNotification({
      userId: peerId,
      title: `Pulse from ${fromName}`,
      body: text.slice(0, 80),
      personId: userId,
      action: 'note',
      askId: thread.id,
    });
  } catch (err) {
    console.warn('pulse notify failed', thread.id, err?.message || err);
  }
  const fresh = await getThread(userId, thread.id);
  return { ok: true, thread: fresh };
}

/** User flags a bounced note as a false positive — stored for review. */
export async function reportGateMistake(userId, threadId, { body, code, reason } = {}) {
  const text = String(body || '').trim().slice(0, NOTE_MAX);
  if (!text) return { ok: false, error: 'Nothing to report.' };
  const { rows } = await query(`SELECT * FROM note_threads WHERE id = $1`, [threadId]);
  const raw = rows[0];
  if (!raw || (raw.a_id !== userId && raw.b_id !== userId)) {
    return { ok: false, error: 'Not found' };
  }
  const peerId = raw.a_id === userId ? raw.b_id : raw.a_id;
  const openTo = await openToFor(peerId);
  const id = newId('ngate');
  await query(
    `INSERT INTO note_gate_reports
       (id, thread_id, user_id, peer_id, body, code, reason, open_to, status)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'open')`,
    [
      id,
      threadId,
      userId,
      peerId,
      text,
      String(code || '').slice(0, 40),
      String(reason || '').slice(0, 240),
      openTo.slice(0, 200),
    ]
  );
  // Kick agent review in the background — founder still has final word.
  void agentReviewGateReport(id).catch((err) => console.warn('gate agent review', err));
  return { ok: true, id };
}

/**
 * Agent re-reads a bounced note and recommends allow / block / unsure.
 * Does not send the note — founder decides.
 */
export async function agentReviewGateReport(reportId) {
  const { rows } = await query(`SELECT * FROM note_gate_reports WHERE id = $1`, [reportId]);
  const report = rows[0];
  if (!report) return { ok: false, error: 'Not found' };

  const topicOk = allowedByOpenTo(report.body, report.open_to);
  const heur = heuristicCheck(report.body, report.open_to);
  let verdict = 'unsure';
  let reason = '';
  let confidence = 0.4;

  const apiKey = process.env.OPENAI_API_KEY?.trim();
  if (apiKey) {
    const model = process.env.OPENAI_MODEL || 'gpt-4o-mini';
    const system = `You review Circle Pulse messages that were blocked, then flagged by the sender as a mistake.
Circle Pulse is short, on-topic, reciprocal. Open to topics may include Catch up, Professional opportunities, Work-related discussions, Event invitations, Advice and mentorship.
Recommend "allow" only if the draft clearly fits at least one selected Open to topic and is not a pitch, recruit spam, fundraising, dating, or a party/nightlife invite when Events is not selected.
Catch up is checking in — not "hey let's party". Sharing email, phone, LinkedIn, or personal links is ALLOWED.
Recommend "block" if it clearly violates those rules.
Recommend "unsure" when judgment is close.
Return ONLY JSON: {"verdict":"allow"|"block"|"unsure","reason":"max 140 chars","confidence":0-1}`;
    const user = `Open to: ${report.open_to || '(none)'}
Block code: ${report.code || '—'}
Block reason shown to user: ${report.reason || '—'}
Keyword topic match: ${topicOk ? 'yes' : 'no'}
Hard heuristic: ${heur.ok ? 'pass' : heur.code}
Draft:
${report.body}`;
    try {
      const res = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        signal: AbortSignal.timeout(8000),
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
        if (v === 'allow' || v === 'block' || v === 'unsure') verdict = v;
        reason = String(parsed.reason || '').slice(0, 160);
        const c = Number(parsed.confidence);
        if (Number.isFinite(c)) confidence = Math.min(1, Math.max(0, c));
      }
    } catch {
      /* fall through to heuristic opinion */
    }
  }

  if (!reason) {
    if (!heur.ok) {
      verdict = 'block';
      reason = `Hard rule: ${heur.reason || heur.code}`;
      confidence = 0.9;
    } else if (topicOk) {
      verdict = 'allow';
      reason = 'Fits a selected Open to topic by keyword; likely a false block.';
      confidence = 0.65;
    } else {
      verdict = 'unsure';
      reason = 'No clear topic match — needs a human read.';
      confidence = 0.45;
    }
  }

  await query(
    `UPDATE note_gate_reports
     SET agent_verdict = $2,
         agent_reason = $3,
         agent_confidence = $4,
         agent_reviewed_at = NOW()
     WHERE id = $1`,
    [reportId, verdict, reason, confidence]
  );
  return { ok: true, verdict, reason, confidence };
}

function serializeGateReport(r) {
  return {
    id: r.id,
    threadId: r.thread_id || undefined,
    userId: r.user_id,
    peerId: r.peer_id || undefined,
    reporterName: r.reporter_name || 'Member',
    peerName: r.peer_name || 'Peer',
    body: r.body,
    code: r.code || '',
    reason: r.reason || '',
    openTo: r.open_to || '',
    status: r.status,
    createdAt: new Date(r.created_at).getTime(),
    agentVerdict: r.agent_verdict || null,
    agentReason: r.agent_reason || '',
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

/** Founder queue of mistake reports. */
export async function listGateReports({ status } = {}) {
  const filter =
    status === 'open'
      ? `WHERE r.status = 'open'`
      : status === 'decided'
        ? `WHERE r.founder_decision IS NOT NULL`
        : '';
  const { rows } = await query(
    `SELECT r.*,
            COALESCE(u.name, 'Member') AS reporter_name,
            COALESCE(p.name, 'Peer') AS peer_name
     FROM note_gate_reports r
     LEFT JOIN users u ON u.id = r.user_id
     LEFT JOIN users p ON p.id = r.peer_id
     ${filter}
     ORDER BY r.created_at DESC
     LIMIT 80`
  );
  return rows.map(serializeGateReport);
}

/**
 * Deliver a founder-allowed bounced note into the live thread (skip topic gate).
 * Returns { delivered, detail }.
 */
async function deliverAllowedGateReport(report) {
  const threadId = report.thread_id;
  const userId = report.user_id;
  const text = String(report.body || '').trim().slice(0, NOTE_MAX);
  if (!threadId || !userId || !text) {
    return { delivered: false, detail: 'Missing thread or body — decision saved only.' };
  }
  const { rows } = await query(`SELECT * FROM note_threads WHERE id = $1`, [threadId]);
  const raw = rows[0];
  if (!raw) return { delivered: false, detail: 'Thread gone — decision saved only.' };
  if (raw.a_id !== userId && raw.b_id !== userId) {
    return { delivered: false, detail: 'Reporter not on thread — decision saved only.' };
  }
  const thread = await maybeExpire(raw);
  if (thread.status !== 'open') {
    return { delivered: false, detail: 'Chat closed — decision saved only.' };
  }
  // Avoid duplicate deliver if founder clicks twice.
  const { rows: dup } = await query(
    `SELECT id FROM note_messages
     WHERE thread_id = $1 AND from_id = $2 AND body = $3
       AND created_at > NOW() - INTERVAL '7 days'
     LIMIT 1`,
    [thread.id, userId, text]
  );
  if (dup[0]) {
    return { delivered: true, detail: 'Already in the chat.' };
  }
  const peerId = thread.a_id === userId ? thread.b_id : thread.a_id;
  const mid = newId('nmsg');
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
  await insertNotification({
    userId: peerId,
    title: `Pulse from ${fromName}`,
    body: text.slice(0, 80),
    personId: userId,
    action: 'note',
    askId: thread.id,
  });
  return { delivered: true, detail: 'Sent into the Pulse chat.' };
}

/** Founder final word — on allow, deliver the bounced note into the thread. */
export async function decideGateReport(reportId, { decision, note } = {}) {
  const d = String(decision || '').toLowerCase();
  if (d !== 'allow' && d !== 'keep_block') {
    return { ok: false, error: 'Decision must be allow or keep_block.' };
  }
  const { rows } = await query(`SELECT * FROM note_gate_reports WHERE id = $1`, [reportId]);
  if (!rows[0]) return { ok: false, error: 'Not found' };
  const report = rows[0];
  if (report.founder_decision) {
    return {
      ok: false,
      error: 'Already decided.',
      report: serializeGateReport(report),
    };
  }

  let delivered = false;
  let deliverDetail = '';
  if (d === 'allow') {
    const out = await deliverAllowedGateReport(report);
    delivered = !!out.delivered;
    deliverDetail = out.detail || '';
  }

  await query(
    `UPDATE note_gate_reports
     SET founder_decision = $2,
         founder_note = $3,
         founder_decided_at = NOW(),
         status = $4
     WHERE id = $1`,
    [reportId, d, String(note || '').slice(0, 240), d === 'allow' ? 'allowed' : 'kept_block']
  );
  const { rows: fresh } = await query(
    `SELECT r.*,
            COALESCE(u.name, 'Member') AS reporter_name,
            COALESCE(p.name, 'Peer') AS peer_name
     FROM note_gate_reports r
     LEFT JOIN users u ON u.id = r.user_id
     LEFT JOIN users p ON p.id = r.peer_id
     WHERE r.id = $1`,
    [reportId]
  );
  return {
    ok: true,
    report: serializeGateReport(fresh[0]),
    delivered,
    detail: d === 'allow' ? deliverDetail : 'Kept blocked.',
  };
}

const OPEN_TO_IDS = ['Catch-up', 'Opportunities', 'Work', 'Events', 'Advice'];
const OPEN_TO_DEFAULT = 'Catch-up, Opportunities, Work';

/** Normalize Open-to chip list; keep at least one topic. Preserves Open floor. */
export function normalizeOpenTo(raw) {
  const floor = isOpenFloor(raw);
  const lower = String(raw || '').toLowerCase();
  const hits = [];
  for (const id of OPEN_TO_IDS) {
    if (lower.includes(id.toLowerCase())) hits.push(id);
  }
  // Aliases
  if (/\bcatch/.test(lower) && !hits.includes('Catch-up')) hits.unshift('Catch-up');
  if (/\bopportunit|\bintro/.test(lower) && !hits.includes('Opportunities')) hits.push('Opportunities');
  if (/\bwork/.test(lower) && !hits.includes('Work')) hits.push('Work');
  if (/\bevent/.test(lower) && !hits.includes('Events')) hits.push('Events');
  if (/\badvice|\bmentor/.test(lower) && !hits.includes('Advice')) hits.push('Advice');
  const ordered = OPEN_TO_IDS.filter((id) => hits.includes(id));
  const topics = (ordered.length ? ordered : OPEN_TO_DEFAULT.split(', ')).join(', ');
  return floor ? `Open-floor, ${topics}` : topics;
}

/** Update what *I* accept in this Pulse (does not change the peer's prefs). */
export async function updateThreadOpenTo(userId, threadId, openToRaw) {
  const { rows } = await query(`SELECT * FROM note_threads WHERE id = $1`, [threadId]);
  const raw = rows[0];
  if (!raw || (raw.a_id !== userId && raw.b_id !== userId)) {
    return { ok: false, error: 'Not found' };
  }
  const openTo = normalizeOpenTo(openToRaw);
  if (raw.a_id === userId) {
    await query(`UPDATE note_threads SET a_open_to = $2, updated_at = NOW() WHERE id = $1`, [
      threadId,
      openTo,
    ]);
  } else {
    await query(`UPDATE note_threads SET b_open_to = $2, updated_at = NOW() WHERE id = $1`, [
      threadId,
      openTo,
    ]);
  }
  const thread = await getThread(userId, threadId);
  return { ok: true, thread };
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
  await insertNotification({
    userId: peerId,
    title: `${fromName} closed the Pulse`,
    body: 'This chat is closed. Open again from Intros when you’re ready.',
    personId: userId,
    action: 'note',
    askId: raw.id,
  });
  const fresh = await getThread(userId, raw.id);
  return { ok: true, thread: fresh };
}
