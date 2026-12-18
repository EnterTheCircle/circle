/**
 * Expo Push — store tokens per user and fan out when inbox rows are written.
 * Tokens look like ExponentPushToken[xxxx].
 */
import { query } from './db.js';

const EXPO_PUSH_URL = 'https://exp.host/--/api/v2/push/send';

export async function ensurePushTables() {
  await query(`
    CREATE TABLE IF NOT EXISTS push_tokens (
      token TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      platform TEXT NOT NULL DEFAULT '',
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS push_tokens_user_idx ON push_tokens(user_id);
  `);
}

export async function upsertPushToken(userId, token, platform = '') {
  const t = String(token || '').trim();
  if (!userId || !t) return { ok: false, error: 'token required' };
  if (!/^Expo(nent)?PushToken\[.+\]$/.test(t)) {
    return { ok: false, error: 'Invalid Expo push token' };
  }
  await ensurePushTables();
  await query(
    `INSERT INTO push_tokens (token, user_id, platform, updated_at)
     VALUES ($1,$2,$3,NOW())
     ON CONFLICT (token) DO UPDATE
       SET user_id = EXCLUDED.user_id,
           platform = EXCLUDED.platform,
           updated_at = NOW()`,
    [t, userId, String(platform || '').slice(0, 20)]
  );
  return { ok: true };
}

export async function removePushToken(userId, token) {
  const t = String(token || '').trim();
  if (!userId || !t) return;
  await query(`DELETE FROM push_tokens WHERE user_id = $1 AND token = $2`, [userId, t]);
}

function deepLinkFor({ action, askId, personId }) {
  if (action === 'pulse_link') return '/privacy-settings';
  if (askId && String(askId).startsWith('note_')) return `/pulse/${askId}`;
  if (action === 'note' && personId) {
    const introQ =
      askId && String(askId).startsWith('intro_')
        ? `&introId=${encodeURIComponent(askId)}`
        : '';
    return `/pulse/new?peerId=${encodeURIComponent(personId)}${introQ}`;
  }
  if (action === 'intro' || action === 'ask' || action === 'note' || askId) return '/introductions';
  if (personId) return `/person/${personId}`;
  return '/notifications';
}

const DEFAULT_NOTIFICATION_PREFS = {
  newConnections: true,
  intros: true,
  notes: true,
};

export function parseNotificationPrefs(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  return {
    newConnections: src.newConnections !== false,
    intros: src.intros !== false,
    notes: src.notes !== false,
  };
}

export function notificationCategory({ action, askId } = {}) {
  if ((askId && String(askId).startsWith('note_')) || action === 'note' || action === 'pulse_link') {
    return 'notes';
  }
  if (action === 'connect' || action === 'invite_confirm') return 'newConnections';
  return 'intros';
}

export async function notificationPrefsForUser(userId) {
  if (!userId) return { ...DEFAULT_NOTIFICATION_PREFS };
  try {
    const { rows } = await query(`SELECT notification_prefs FROM profiles WHERE user_id = $1`, [
      userId,
    ]);
    return parseNotificationPrefs(rows[0]?.notification_prefs);
  } catch {
    return { ...DEFAULT_NOTIFICATION_PREFS };
  }
}

export async function saveNotificationPrefs(userId, incoming) {
  const current = await notificationPrefsForUser(userId);
  const patch = {};
  for (const key of ['newConnections', 'intros', 'notes']) {
    if (typeof incoming?.[key] === 'boolean') patch[key] = incoming[key];
  }
  const next = { ...current, ...patch };
  await query(
    `UPDATE profiles SET notification_prefs = $2::jsonb, updated_at = NOW() WHERE user_id = $1`,
    [userId, JSON.stringify(next)]
  );
  return next;
}

export async function userAllowsPush(userId, payload) {
  const prefs = await notificationPrefsForUser(userId);
  const category = notificationCategory(payload);
  return prefs[category] !== false;
}

async function tokensForUser(userId) {
  await ensurePushTables();
  const { rows } = await query(`SELECT token FROM push_tokens WHERE user_id = $1`, [userId]);
  return rows.map((r) => r.token).filter(Boolean);
}

async function dropBadTokens(tokens) {
  const list = (tokens || []).filter(Boolean);
  if (!list.length) return;
  await query(`DELETE FROM push_tokens WHERE token = ANY($1::text[])`, [list]);
}

/**
 * Best-effort Expo Push send. Never throws to callers.
 */
export async function sendPushToUser(userId, { title, body, action, askId, personId } = {}) {
  try {
    const allowed = await userAllowsPush(userId, { action, askId });
    if (!allowed) return { ok: true, sent: 0, skipped: true };
    const tokens = await tokensForUser(userId);
    if (!tokens.length) return { ok: true, sent: 0 };

    const url = deepLinkFor({ action, askId, personId });
    const messages = tokens.map((to) => ({
      to,
      sound: 'default',
      title: String(title || 'Circle').slice(0, 80),
      body: String(body || '').slice(0, 160),
      data: { url },
      priority: 'high',
      channelId: 'default',
    }));

    const res = await fetch(EXPO_PUSH_URL, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Accept-Encoding': 'gzip, deflate',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(messages),
    });
    const data = await res.json().catch(() => ({}));
    const tickets = Array.isArray(data?.data) ? data.data : data?.data ? [data.data] : [];
    const bad = [];
    tickets.forEach((t, i) => {
      if (t?.status === 'error') {
        const err = t?.details?.error || t?.message || '';
        if (/DeviceNotRegistered|InvalidCredentials|MismatchSenderId/i.test(String(err))) {
          bad.push(tokens[i]);
        }
        console.warn('expo push ticket error', err);
      }
    });
    if (bad.length) await dropBadTokens(bad);
    return { ok: true, sent: tokens.length - bad.length };
  } catch (err) {
    console.warn('sendPushToUser failed', err?.message || err);
    return { ok: false, sent: 0 };
  }
}
