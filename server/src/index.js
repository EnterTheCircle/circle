import { loadEnv } from './loadEnv.js';
loadEnv();

import express from 'express';
import cors from 'cors';
import { migrate, query, withTransaction } from './db.js';
import {
  createSession,
  hashPassword,
  passwordMeetsPolicy,
  PASSWORD_REJECTED,
  newId,
  newToken,
  publicUser,
  userFromAuth,
} from './auth.js';
import {
  addKnownLink,
  addKnownPending,
  applyReferral,
  areConnected,
  findSurya,
  findUserByFirstName,
  getOrCreateReferralCode,
  insertNotification,
  knownForUser,
  knownPhoneKey,
  listKnownPending,
  healConnectionSymmetry,
  healEdgesForUser,
  linkUsers,
  promoteMutualKnown,
  introRevealedPeerIds,
  networkForUser,
  parsePrivacy,
  resolveKnownPendingOnSignup,
  rowToPerson,
  unlinkUsers,
  allowsIntroRequests,
  allowsMakingIntros,
} from './people.js';
import { lookupLinkedInMatches } from './linkedin.js';
import {
  checkTwilioVerify,
  hashOtpCode,
  phoneDigits,
  sendOtp,
  sendSmsOtp,
  smsProviderStatus,
  toE164,
} from './sms.js';
import {
  activatePhrase,
  confirmInvitePending,
  confirmPhrase,
  consumeInviteToken,
  ensureConnectTables,
  getActiveInviteToken,
  listInvitePendingForOwner,
  listPendingForUser,
  mintInviteToken,
  registerLivePhrase,
} from './connect.js';
import {
  closeThread,
  ensureNoteTables,
  expireInactiveThreads,
  getThread,
  listThreads,
  openThread,
  agentReviewGateReport,
  decideGateReport,
  listGateReports,
  reportGateMistake,
  sendMessage,
  updateThreadOpenTo,
  normalizeOpenTo,
  deliverAllowedGateReport,
} from './notes.js';
import {
  appendRuleSentence,
  createTopic,
  customTopicsEnabledFor,
  decideHeld,
  deleteTopic,
  ensureCustomTopicTables,
  heldCount,
  listHeld,
  listMyTopics,
  publicCard,
  refineTopic,
  updateTopic,
} from './customTopics.js';
import {
  ensurePulseLinkTables,
  openPulseLink,
  pulseLinkStatus,
  remintPulseLink,
  syncPulseLinkForPrivacy,
} from './pulseLink.js';
import { activityLog, listAccounts, productKpis } from './founderOps.js';
import { validateIntroNote } from './introNotes.js';
import {
  agentInvestigateBug,
  decideBugReport,
  ensureBugTables,
  listBugReports,
  queueBugFix,
  submitBugReport,
} from './bugs.js';
import {
  ensurePushTables,
  notificationPrefsForUser,
  removePushToken,
  saveNotificationPrefs,
  upsertPushToken,
} from './push.js';
import { LEGAL_PRIVACY_URL, LEGAL_TERMS_URL, PRIVACY_HTML, TERMS_HTML } from './legalPages.js';

/** App deep link only — no public website. */
function publicJoinUrl(code) {
  return `mycircle://join/${encodeURIComponent(String(code || '').trim())}`;
}

const app = express();
const PORT = process.env.PORT || 10000;
const ORIGIN = process.env.CORS_ORIGIN || '*';

app.use(
  cors({
    origin: ORIGIN === '*' ? true : ORIGIN.split(',').map((s) => s.trim()),
  })
);
// Profile photos are often data-URLs; allow room for a compressed JPEG.
app.use(express.json({ limit: '8mb' }));

app.get('/health', (_req, res) => {
  res.json({ ok: true, service: 'circle-api' });
});

/** Public legal pages for App Store Connect (HTTPS). */
app.get('/privacy', (_req, res) => {
  res.type('html').send(PRIVACY_HTML);
});
app.get('/terms', (_req, res) => {
  res.type('html').send(TERMS_HTML);
});
app.get('/legal', (_req, res) => {
  res.json({
    ok: true,
    privacy: LEGAL_PRIVACY_URL,
    terms: LEGAL_TERMS_URL,
  });
});

function isFounderUsername(username) {
  const u = String(username || '').toLowerCase();
  return u === 'suryakanna' || u === 'suryakhanna' || u === 'founder';
}

async function requireFounder(req, res) {
  const user = await userFromAuth(req);
  if (!user) {
    res.status(401).json({ ok: false, error: 'Unauthorized' });
    return null;
  }
  if (isFounderUsername(user.username)) return user;
  // Phone / reserved username only — never grant founder by display name alone.
  try {
    const digits = String(user.phone || '').replace(/\D/g, '');
    const last10 = digits.length >= 10 ? digits.slice(-10) : '';
    if (last10 === '9297861716' || digits === '19297861716') return user;
  } catch {
    /* ignore */
  }
  res.status(403).json({ ok: false, error: 'Founder only.' });
  return null;
}

async function recordEvent({ type, path = '', visitorId = '', userId = null, meta = {} }) {
  const id = newId('ev');
  await query(
    `INSERT INTO analytics_events (id, type, path, visitor_id, user_id, meta)
     VALUES ($1,$2,$3,$4,$5,$6)`,
    [id, type, path.slice(0, 200), String(visitorId || '').slice(0, 80), userId, JSON.stringify(meta)]
  );
  return id;
}

/** Public: page visits + client-reported connects (no secrets). */
app.post('/analytics/track', async (req, res) => {
  try {
    const type = String(req.body.type || '').trim();
    const allowed = new Set(['visit', 'connect', 'connect_ask']);
    if (!allowed.has(type)) {
      return res.status(400).json({ ok: false, error: 'Unknown event type.' });
    }
    const path = String(req.body.path || '/');
    const visitorId = String(req.body.visitorId || '');
    const meta = typeof req.body.meta === 'object' && req.body.meta ? req.body.meta : {};
    const user = await userFromAuth(req);
    await recordEvent({
      type,
      path,
      visitorId,
      userId: user?.id || null,
      meta,
    });
    res.json({ ok: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ ok: false, error: 'Track failed.' });
  }
});

/** Founder-only funnel stats. */
app.get('/founder/stats', async (req, res) => {
  try {
    const founder = await requireFounder(req, res);
    if (!founder) return;

    const [visits, uniques, signups, connects, asks, byDay, topPaths, recentUsers, recentConnects] =
      await Promise.all([
        query(`SELECT COUNT(*)::int AS n FROM analytics_events WHERE type = 'visit'`),
        query(
          `SELECT COUNT(DISTINCT visitor_id)::int AS n FROM analytics_events WHERE type = 'visit' AND visitor_id <> ''`
        ),
        query(
          `SELECT COUNT(*)::int AS n FROM users WHERE LOWER(username) NOT IN ('founder','suryakanna','suryakhanna')`
        ),
        query(`SELECT COUNT(*)::int AS n FROM analytics_events WHERE type = 'connect'`),
        query(`SELECT COUNT(*)::int AS n FROM analytics_events WHERE type = 'connect_ask'`),
        query(
          `SELECT to_char(day, 'YYYY-MM-DD') AS day,
                  COALESCE(SUM(CASE WHEN type = 'visit' THEN 1 ELSE 0 END), 0)::int AS visits,
                  COALESCE(SUM(CASE WHEN type = 'signup' THEN 1 ELSE 0 END), 0)::int AS signups,
                  COALESCE(SUM(CASE WHEN type = 'connect' THEN 1 ELSE 0 END), 0)::int AS connects
           FROM (
             SELECT date_trunc('day', created_at) AS day, type
             FROM analytics_events
             WHERE created_at > NOW() - INTERVAL '14 days'
             UNION ALL
             SELECT date_trunc('day', created_at), 'signup'
             FROM users
             WHERE LOWER(username) NOT IN ('founder','suryakanna','suryakhanna')
               AND created_at > NOW() - INTERVAL '14 days'
           ) t
           GROUP BY day
           ORDER BY day ASC`
        ),
        query(
          `SELECT path, COUNT(*)::int AS n
           FROM analytics_events
           WHERE type = 'visit' AND path <> ''
           GROUP BY path
           ORDER BY n DESC
           LIMIT 8`
        ),
        query(
          `SELECT u.name, u.username, u.created_at, COALESCE(p.location, '') AS location
           FROM users u
           LEFT JOIN profiles p ON p.user_id = u.id
           WHERE LOWER(u.username) NOT IN ('founder','suryakanna','suryakhanna')
           ORDER BY u.created_at DESC
           LIMIT 20`
        ),
        query(
          `SELECT created_at, path, meta, visitor_id
           FROM analytics_events
           WHERE type = 'connect'
           ORDER BY created_at DESC
           LIMIT 20`
        ),
      ]);

    const today = await query(
      `SELECT
         (SELECT COUNT(*)::int FROM analytics_events WHERE type = 'visit' AND created_at::date = CURRENT_DATE) AS visits,
         (SELECT COUNT(*)::int FROM users WHERE LOWER(username) NOT IN ('founder','suryakanna','suryakhanna') AND created_at::date = CURRENT_DATE) AS signups,
         (SELECT COUNT(*)::int FROM analytics_events WHERE type = 'connect' AND created_at::date = CURRENT_DATE) AS connects`
    );

    const [product, activity] = await Promise.all([
      productKpis().catch(() => null),
      activityLog({ limit: 80 }).catch(() => []),
    ]);

    res.json({
      ok: true,
      totals: {
        visits: visits.rows[0].n,
        uniqueVisitors: uniques.rows[0].n,
        signups: signups.rows[0].n,
        connects: connects.rows[0].n,
        connectAsks: asks.rows[0].n,
      },
      today: today.rows[0],
      last14Days: byDay.rows,
      topPaths: topPaths.rows,
      recentSignups: recentUsers.rows.map((r) => ({
        name: r.name,
        username: r.username,
        location: r.location,
        createdAt: r.created_at,
      })),
      recentConnects: recentConnects.rows.map((r) => ({
        createdAt: r.created_at,
        path: r.path,
        meta: r.meta,
        visitorId: r.visitor_id,
      })),
      product: product || undefined,
      activity: activity || [],
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ ok: false, error: 'Stats failed.' });
  }
});

app.get('/founder/accounts', async (req, res) => {
  try {
    const founder = await requireFounder(req, res);
    if (!founder) return;
    const accounts = await listAccounts();
    res.json({ ok: true, accounts });
  } catch (err) {
    console.error(err);
    res.status(500).json({ ok: false, error: 'Accounts failed.' });
  }
});

app.get('/founder/activity', async (req, res) => {
  try {
    const founder = await requireFounder(req, res);
    if (!founder) return;
    const limit = Number(req.query.limit || 80);
    const activity = await activityLog({ limit });
    res.json({ ok: true, activity });
  } catch (err) {
    console.error(err);
    res.status(500).json({ ok: false, error: 'Activity failed.' });
  }
});

app.post('/auth/signup', async (req, res) => {
  try {
    const firstName = String(req.body.firstName || '').trim();
    const lastName = String(req.body.lastName || '').trim();
    let username = String(req.body.username || '')
      .trim()
      .toLowerCase()
      .replace(/^@/, '');
    const password = String(req.body.password || '');
    // Reach-out is Circle Pulse only — ignore any off-app channel from clients.
    const channel = 'mycircle';
    const credential = '';
    const rawLocation = String(req.body.location || '').trim().slice(0, 120);
    // Older builds send 'Unknown' when the city was skipped; location now comes from the share card.
    const location = /^unknown$/i.test(rawLocation) ? '' : rawLocation;
    const optionalEmail = String(req.body.email || '').trim().toLowerCase();
    const phoneE164 = toE164(req.body.phone || '');
    const phoneD = phoneDigits(phoneE164);
    const name = `${firstName} ${lastName}`.trim();

    if (firstName.length < 1 || lastName.length < 1) {
      return res.status(400).json({ ok: false, error: 'Enter your first and last name.' });
    }
    if (phoneD.length < 10 || phoneD.length > 15) {
      return res.status(400).json({ ok: false, error: 'Enter a valid phone number.' });
    }
    // Require a completed SMS OTP for this phone before creating a new account.
    {
      const { rows: gates } = await query(
        `SELECT phone FROM phone_otps
         WHERE phone = $1 AND purpose = 'signup_verified' AND expires_at > NOW()
         LIMIT 1`,
        [phoneE164]
      );
      if (!gates.length) {
        return res.status(403).json({
          ok: false,
          code: 'PHONE_NOT_VERIFIED',
          error: 'Verify your phone with the SMS code before creating an account.',
        });
      }
      await query(`DELETE FROM phone_otps WHERE phone = $1`, [phoneE164]);
    }
    // Internal handle only — client auto-builds from name+phone; never a signup form field.
    if (!/^[a-z0-9._]{3,20}$/.test(username)) {
      const base = `${firstName}${lastName}`.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 12) || 'member';
      username = `${base}${phoneD.slice(-4)}`.slice(0, 20);
      if (username.length < 3) username = `m${phoneD.slice(-8)}`.slice(0, 20);
    }
    if (!passwordMeetsPolicy(password)) {
      return res.status(400).json({ ok: false, error: PASSWORD_REJECTED });
    }
    // Phone is the account key. Same phone + correct password → session (no password overwrite).
    // Never take over an account from signup alone — that was an open takeover.
    if (/^(founder|admin|circle|support|suryakanna|suryakhanna)$/i.test(username)) {
      username = `m${phoneD}`.slice(-12);
      if (username.length < 3) username = `u${Date.now().toString(36)}`.slice(0, 20);
    }
    const byPhone = await query(
      `SELECT * FROM users WHERE phone = $1 OR phone = $2 LIMIT 1`,
      [phoneE164, phoneD]
    );
    if (byPhone.rows.length) {
      const existing = byPhone.rows[0];
      if (hashPassword(password, existing.id) !== existing.password_hash) {
        return res.status(409).json({
          ok: false,
          code: 'ACCOUNT_EXISTS',
          error: 'An account with this phone already exists. Sign in or use a one-time code.',
        });
      }
      const token = await createSession(existing.id);
      return res.json({
        ok: true,
        token,
        user: publicUser(existing),
        existingAccount: true,
      });
    }

    // Legacy rows may lack phone but still hold the auto name+last4 handle.
    // Only log in when the stored phone digits match AND the password is correct.
    const byUsername = await query(`SELECT * FROM users WHERE username = $1 LIMIT 1`, [username]);
    if (byUsername.rows.length) {
      const existing = byUsername.rows[0];
      const existingPhone = phoneDigits(existing.phone || '');
      const sameAccount = existingPhone && existingPhone === phoneD;
      if (sameAccount) {
        if (hashPassword(password, existing.id) !== existing.password_hash) {
          return res.status(409).json({
            ok: false,
            code: 'ACCOUNT_EXISTS',
            error: 'An account with this phone already exists. Sign in or use a one-time code.',
          });
        }
        const token = await createSession(existing.id);
        return res.json({
          ok: true,
          token,
          user: publicUser(existing),
          existingAccount: true,
        });
      }
      username = `m${phoneD}`.slice(-12);
      if (username.length < 3) username = `u${Date.now().toString(36)}`.slice(0, 20);
    }

    const id = newId('u');
    const email = optionalEmail || `${username}@circle.local`;
    const passwordHash = hashPassword(password, id);

    await query(
      `INSERT INTO users
        (id, email, username, name, first_name, last_name, phone, channel, credential, password_hash)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
      [
        id,
        email,
        username,
        name,
        firstName,
        lastName,
        phoneE164,
        channel,
        credential,
        passwordHash,
      ]
    );

    await query(
      `INSERT INTO profiles (user_id, name, location, profession, bio, interests, photo, first10k)
       VALUES ($1,$2,$3,$4,$5,$6,$7,FALSE)`,
      [
        id,
        name,
        location,
        'Member',
        'Building meaningful connections in the real world. Your circle is your world.',
        JSON.stringify([]),
        '', // no stock portrait — client shows neutral silhouette until they upload
      ]
    );

    // Soft-Known contacts who saved this phone → Known + notify “add them to Circle”.
    try {
      await resolveKnownPendingOnSignup(id, phoneE164, name);
    } catch (knownErr) {
      console.error('known pending resolve on signup failed', knownErr);
    }

    // Personal app invite: joiner soft-adds inviter (helps mutual Known).
    try {
      const ref = String(req.body.referralCode || req.body.referredBy || '').trim();
      if (ref) await applyReferral({ joinerId: id, code: ref });
    } catch (refErr) {
      console.error('referral on signup failed', refErr);
    }

    const token = await createSession(id);
    const user = publicUser({
      id,
      email,
      username,
      name,
      first_name: firstName,
      last_name: lastName,
      phone: phoneE164,
      channel,
      credential,
    });
    try {
      await recordEvent({
        type: 'signup',
        path: '/signup',
        visitorId: String(req.body.visitorId || ''),
        userId: id,
        meta: { username, location, channel },
      });
    } catch {
      /* analytics must not block signup */
    }

    res.json({ ok: true, token, user });
  } catch (err) {
    // Race on unique phone/username/email: never overwrite password — login only if hash matches.
    const phoneRetry = phoneDigits(String(req.body?.phone || ''));
    if (err && (err.code === '23505' || /unique|duplicate/i.test(String(err.message || ''))) && phoneRetry.length >= 10) {
      try {
        const phoneE164Retry = toE164(String(req.body.phone || ''));
        const passwordRetry = String(req.body.password || '');
        const { rows } = await query(
          `SELECT * FROM users WHERE phone = $1 OR phone = $2 LIMIT 1`,
          [phoneE164Retry, phoneRetry]
        );
        if (rows[0]) {
          const existing = rows[0];
          if (hashPassword(passwordRetry, existing.id) === existing.password_hash) {
            const token = await createSession(existing.id);
            return res.json({
              ok: true,
              token,
              user: publicUser(existing),
              existingAccount: true,
            });
          }
          return res.status(409).json({
            ok: false,
            code: 'ACCOUNT_EXISTS',
            error: 'An account with this phone already exists. Sign in or use a one-time code.',
          });
        }
        return res.status(409).json({
          ok: false,
          error: 'That email or username is already in use. Try a different one or sign in.',
        });
      } catch (retryErr) {
        console.error(retryErr);
      }
    }
    console.error(err);
    res.status(500).json({ ok: false, error: 'Signup failed.' });
  }
});

/** Phone variants for lookup: E.164, full digits, and US national 10-digit only. */
function phoneLookupKeys(raw) {
  const keyE164 = toE164(raw);
  const keyD = phoneDigits(keyE164);
  const national10 = keyE164.startsWith('+1') && keyD.length === 11 ? keyD.slice(1) : '';
  return { keyE164, keyD, national10 };
}

app.post('/auth/signin', async (req, res) => {
  try {
    const key = String(req.body.username || req.body.phone || '')
      .trim()
      .toLowerCase()
      .replace(/^@/, '');
    const password = String(req.body.password || '');
    const { keyE164, keyD, national10 } = phoneLookupKeys(key);
    const { rows } = await query(
      `SELECT * FROM users
       WHERE username = $1 OR email = $1
          OR ($2 <> '' AND (
                phone = $2 OR phone = $3 OR phone = $4
             OR credential = $2 OR credential = $3 OR credential = $4
          ))
       LIMIT 1`,
      [key, keyE164, keyD, national10 || null]
    );
    const user = rows[0];
    if (!user) return res.status(401).json({ ok: false, error: 'Incorrect phone number or password.' });
    const hash = hashPassword(password, user.id);
    if (hash !== user.password_hash) {
      return res.status(401).json({ ok: false, error: 'Incorrect phone number or password.' });
    }
    // Heal bare 10-digit phones to E.164 so future OTP/login lookups are consistent.
    // Never "heal" from a username like nimishtester1002 → digits "1002" → "+1002".
    if (
      keyE164 &&
      phoneDigits(keyE164).length >= 10 &&
      phoneDigits(user.phone || '') !== phoneDigits(keyE164)
    ) {
      await query(`UPDATE users SET phone = $1 WHERE id = $2`, [keyE164, user.id]);
    }
    const token = await createSession(user.id);
    res.json({ ok: true, token, user: publicUser({ ...user, phone: keyE164 || user.phone }) });
  } catch (err) {
    console.error(err);
    res.status(500).json({ ok: false, error: 'Sign in failed.' });
  }
});

app.post('/auth/signout', async (req, res) => {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : '';
  if (token) await query(`DELETE FROM sessions WHERE token = $1`, [token]);
  res.json({ ok: true });
});

app.get('/me', async (req, res) => {
  const user = await userFromAuth(req);
  if (!user) return res.status(401).json({ ok: false, error: 'Unauthorized' });
  const profile = await query(`SELECT * FROM profiles WHERE user_id = $1`, [user.id]);
  const row = profile.rows[0] || null;
  if (row) {
    row.notification_prefs = await notificationPrefsForUser(user.id);
  }
  res.json({ ok: true, user: publicUser(user), profile: row });
});

app.get('/me/network', async (req, res) => {
  try {
    const user = await userFromAuth(req);
    if (!user) return res.status(401).json({ ok: false, error: 'Unauthorized' });
    const network = await networkForUser(user.id, user.username);
    const circleIds = new Set((network.first || []).map((p) => p.id));
    const known = (await knownForUser(user.id)).filter((p) => !circleIds.has(p.id));
    res.json({ ok: true, ...network, known });
  } catch (err) {
    console.error(err);
    res.status(500).json({ ok: false, error: 'Network failed.' });
  }
});

/** Remove a mutual Circle edge. Both sides drop. */
app.delete('/me/circle/:personId', async (req, res) => {
  try {
    const user = await userFromAuth(req);
    if (!user) return res.status(401).json({ ok: false, error: 'Unauthorized' });
    const personId = String(req.params.personId || '').trim();
    if (!personId || personId === user.id) {
      return res.status(400).json({ ok: false, error: 'Cannot remove that person.' });
    }
    // Removal is silent: the other person is never notified.
    await unlinkUsers(user.id, personId);
    res.json({ ok: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ ok: false, error: 'Could not remove from Circle.' });
  }
});

/**
 * Founder QA: wire simulator accounts for intro / phrase tests.
 * Body: { bridge: "Arjun", peer: "Nimish" }
 * Graph: Surya ↔ bridge ↔ peer. Never unlink Surya ↔ bridge (TestFlight orbit).
 */
app.post('/founder/qa-wire', async (req, res) => {
  try {
    const founder = await requireFounder(req, res);
    if (!founder) return;
    const bridgeName = String(req.body.bridge || req.body.misha || 'Arjun').trim();
    const peerName = String(req.body.peer || req.body.nimish || 'Nimish').trim();
    const surya = await findSurya();
    if (!surya) return res.status(404).json({ ok: false, error: 'Surya account not found.' });
    const bridge = await findUserByFirstName(bridgeName);
    if (!bridge) {
      return res.status(404).json({ ok: false, error: `No account with first name “${bridgeName}”.` });
    }
    const peer = await findUserByFirstName(peerName);
    if (!peer) {
      return res.status(404).json({ ok: false, error: `No account with first name “${peerName}”.` });
    }
    await linkUsers(surya.id, bridge.id);
    await linkUsers(bridge.id, peer.id);
    // Peer should stay FoF on Surya’s orbit (through the bridge), not Direct.
    await unlinkUsers(surya.id, peer.id);

    res.json({
      ok: true,
      surya: { id: surya.id, name: surya.name },
      bridge: { id: bridge.id, name: bridge.name },
      peer: { id: peer.id, name: peer.name },
      known: 'none',
      circle: `${surya.name} ↔ ${bridge.first_name || bridgeName} ↔ ${peer.first_name || peerName}`,
      note: 'Pull-to-refresh / reopen the app on TestFlight and both sims.',
    });
  } catch (err) {
    console.error('qa-wire', err);
    res.status(500).json({ ok: false, error: err.message || 'QA wire failed.' });
  }
});

/**
 * Founder QA: turn the sim “Misha” account into Arjun, heal Nimish phone, set passwords, re-wire.
 * Avoids confusion with the real-life Misha tester.
 */
app.post('/founder/qa-arjun-sims', async (req, res) => {
  try {
    const founder = await requireFounder(req, res);
    if (!founder) return;
    const surya = await findSurya();
    if (!surya) return res.status(404).json({ ok: false, error: 'Surya account not found.' });

    const ARJUN_PHONE = '+12125551001';
    const NIMISH_PHONE = '+12125551002';
    const PASS = String(req.body.password || 'circle-test-1');

    // Prefer the recent sim Misha Khan; fall back to any Misha.
    let arjun =
      (await query(
        `SELECT * FROM users
         WHERE LOWER(name) = 'misha khan' OR LOWER(username) = 'mishakhan0565'
         ORDER BY created_at DESC LIMIT 1`
      )).rows[0] || (await findUserByFirstName('Misha')) || (await findUserByFirstName('Arjun'));

    if (!arjun) {
      return res.status(404).json({ ok: false, error: 'No Misha/Arjun sim account to rename.' });
    }

    const arjunName = 'Arjun Sim';
    const arjunUser = 'arjunsim1001';
    await query(
      `UPDATE users SET
         first_name = 'Arjun',
         last_name = 'Sim',
         name = $1,
         username = $2,
         phone = $3,
         password_hash = $4,
         credential = $3,
         channel = 'imessage'
       WHERE id = $5`,
      [arjunName, arjunUser, ARJUN_PHONE, hashPassword(PASS, arjun.id), arjun.id]
    );
    await query(
      `UPDATE profiles SET name = $1 WHERE user_id = $2`,
      [arjunName, arjun.id]
    );

    let nimish = await findUserByFirstName('Nimish');
    if (!nimish) {
      return res.status(404).json({ ok: false, error: 'Nimish account missing — create it first.' });
    }
    await query(
      `UPDATE users SET
         phone = $1,
         password_hash = $2,
         credential = $1,
         channel = 'imessage',
         first_name = 'Nimish',
         last_name = 'Sim',
         name = 'Nimish Sim'
       WHERE id = $3`,
      [NIMISH_PHONE, hashPassword(PASS, nimish.id), nimish.id]
    );
    await query(`UPDATE profiles SET name = 'Nimish Sim' WHERE user_id = $1`, [nimish.id]);

    // Refresh rows
    arjun = (await query(`SELECT * FROM users WHERE id = $1`, [arjun.id])).rows[0];
    nimish = (await query(`SELECT * FROM users WHERE id = $1`, [nimish.id])).rows[0];

    // Keep Surya ↔ Arjun Circle (TestFlight + phrase). Nimish stays FoF through Arjun.
    await linkUsers(surya.id, arjun.id);
    await unlinkUsers(surya.id, nimish.id);
    await linkUsers(arjun.id, nimish.id);

    res.json({
      ok: true,
      password: PASS,
      arjun: {
        id: arjun.id,
        name: arjun.name,
        phone: ARJUN_PHONE,
        username: arjunUser,
      },
      nimish: {
        id: nimish.id,
        name: 'Nimish Sim',
        phone: NIMISH_PHONE,
        username: nimish.username,
      },
      known: 'none',
      circle: 'Surya ↔ Arjun ↔ Nimish',
      logins: {
        arjun: { phone: '(212) 555-1001', password: PASS },
        nimish: { phone: '(212) 555-1002', password: PASS },
      },
    });
  } catch (err) {
    console.error('qa-arjun-sims', err);
    res.status(500).json({ ok: false, error: err.message || 'QA arjun setup failed.' });
  }
});

/** 1sts of a person you’re already connected to (for “ask them to intro you”). */
app.get('/people/:id/circle', async (req, res) => {
  try {
    const user = await userFromAuth(req);
    if (!user) return res.status(401).json({ ok: false, error: 'Unauthorized' });
    const personId = String(req.params.id || '');
    if (!personId) return res.status(400).json({ ok: false, error: 'Missing person.' });

    const link = await query(
      `SELECT 1 FROM connections
       WHERE (user_id = $1 AND person_id = $2) OR (user_id = $2 AND person_id = $1)
       LIMIT 1`,
      [user.id, personId]
    );
    if (!link.rows.length) {
      return res.status(403).json({ ok: false, error: 'Only available for people in your circle.' });
    }
    await healEdgesForUser(user.id);
    await healEdgesForUser(personId);
    const revealed = await introRevealedPeerIds(user.id);

    const viaRow = await query(`SELECT name, first_name FROM users WHERE id = $1`, [personId]);
    const viaName = viaRow.rows[0]?.name || viaRow.rows[0]?.first_name || '';

    const { rows } = await query(
      `SELECT u.id, u.username, u.name, u.first_name, u.last_name, u.channel, u.credential,
              COALESCE(p.location, '') AS location,
              COALESCE(p.profession, 'Member') AS profession,
              COALESCE(p.company, '') AS company,
              COALESCE(p.bio, '') AS bio,
              COALESCE(p.photo, '') AS photo,
              COALESCE(p.interests, '[]'::jsonb) AS interests,
              COALESCE(p.privacy, '{}'::jsonb) AS privacy
       FROM (
         SELECT person_id AS oid FROM connections WHERE user_id = $1
         UNION
         SELECT user_id AS oid FROM connections WHERE person_id = $1
       ) x
       JOIN users u ON u.id = x.oid
       LEFT JOIN profiles p ON p.user_id = u.id
       WHERE u.id <> $1 AND u.id <> $2
       ORDER BY u.created_at ASC`,
      [personId, user.id]
    );

    res.json({
      ok: true,
      people: rows
        .map((r) =>
          rowToPerson(r, 2, viaName, personId, {
            revealIdentity: revealed.has(r.id),
          })
        )
        .filter(Boolean),
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ ok: false, error: 'Circle lookup failed.' });
  }
});

app.post('/intros', async (req, res) => {
  try {
    const user = await userFromAuth(req);
    if (!user) return res.status(401).json({ ok: false, error: 'Unauthorized' });
    const kind = String(req.body.kind || 'ask_bridge');
    const toId = String(req.body.toId || '');
    let toName = String(req.body.toName || 'Someone');
    const bridgeId = req.body.bridgeId ? String(req.body.bridgeId) : null;
    let bridgeName = String(req.body.bridgeName || '');
    const reasonCheck = validateIntroNote(req.body.reason || '');
    if (!reasonCheck.ok) return res.status(400).json({ ok: false, error: reasonCheck.error });
    const reason = reasonCheck.note;

    const gateIds = [toId, bridgeId].filter(Boolean);
    const privacyById = new Map();
    if (gateIds.length) {
      const { rows: privRows } = await query(
        `SELECT user_id, privacy FROM profiles WHERE user_id = ANY($1::text[])`,
        [gateIds]
      );
      for (const row of privRows) privacyById.set(row.user_id, parsePrivacy(row.privacy));
    }

    // Target opted out of being introduced. introduce_her notifies the bridge person.
    if ((kind === 'ask_bridge' || kind === 'ask_her_circle') && toId) {
      if (!allowsIntroRequests(privacyById.get(toId))) {
        return res.status(403).json({
          ok: false,
          code: 'INTROS_DISABLED',
          error: 'This person is not accepting introduction requests.',
        });
      }
    }
    if (kind === 'introduce_her' && (bridgeId || toId)) {
      const recipientId = bridgeId || toId;
      if (!allowsIntroRequests(privacyById.get(recipientId))) {
        return res.status(403).json({
          ok: false,
          code: 'INTROS_DISABLED',
          error: 'This person is not accepting introduction requests.',
        });
      }
    }
    // Bridge opted out of being asked to introduce someone.
    if ((kind === 'ask_bridge' || kind === 'ask_her_circle') && bridgeId) {
      if (!allowsMakingIntros(privacyById.get(bridgeId))) {
        return res.status(403).json({
          ok: false,
          code: 'MAKE_INTROS_DISABLED',
          error: 'This person is not making introductions.',
        });
      }
    }

    const targetPriv = toId ? privacyById.get(toId) || {} : {};
    const targetConfidential =
      kind === 'ask_bridge' || kind === 'ask_her_circle'
        ? targetPriv.ghostToSecond === true
        : !!req.body.targetConfidential;

    // Always store real names. Ghost identity is masked per viewer on read.
    const nameIds = [toId, bridgeId].filter(Boolean);
    if (nameIds.length) {
      const { rows: nameRows } = await query(
        `SELECT id, name, first_name FROM users WHERE id = ANY($1::text[])`,
        [nameIds]
      );
      const names = new Map(nameRows.map((r) => [r.id, r.name || r.first_name || '']));
      if (toId && names.get(toId)) toName = names.get(toId);
      if (bridgeId && names.get(bridgeId)) bridgeName = names.get(bridgeId);
    }

    // Block duplicate in-flight asks to the same person.
    if (toId && (kind === 'ask_bridge' || kind === 'ask_her_circle')) {
      const { rows: dupRows } = await query(
        `SELECT id, bridge_name FROM intro_requests
         WHERE from_id = $1 AND to_id = $2
           AND status IN ('pending', 'awaiting_target')
         ORDER BY created_at DESC
         LIMIT 1`,
        [user.id, toId]
      );
      if (dupRows[0]) {
        const bridge =
          String(dupRows[0].bridge_name || 'them').trim().split(/\s+/)[0] || 'them';
        const target = targetConfidential
          ? 'them'
          : String(toName || 'them').trim().split(/\s+/)[0] || 'them';
        return res.status(409).json({
          ok: false,
          code: 'INTRO_PENDING',
          error: `Already asked ${bridge} to introduce you to ${target}`,
        });
      }
    }

    // ask_bridge requires a bridge — never create a silent orphan intro.
    if (kind === 'ask_bridge' && !bridgeId) {
      return res.status(400).json({
        ok: false,
        error: 'Pick who should introduce you.',
      });
    }

    const id = newId('intro');

    await query(
      `INSERT INTO intro_requests
        (id, user_id, type, kind, from_name, from_id, to_name, to_id, bridge_name, bridge_id, reason, mutual, status, target_confidential)
       VALUES ($1,$2,'sent',$3,$4,$5,$6,$7,$8,$9,$10,$11,'pending',$12)`,
      [
        id,
        user.id,
        kind,
        user.name,
        user.id,
        toName,
        toId,
        bridgeName,
        bridgeId,
        reason,
        bridgeName || 'Mutual',
        targetConfidential,
      ]
    );

    // Notify the right person.
    const notifyUserId =
      kind === 'ask_her_circle' || kind === 'offer_help' || kind === 'introduce_her'
        ? bridgeId || toId
        : bridgeId;
    if (notifyUserId) {
      const titles = {
        ask_her_circle: 'Introduction',
        offer_help: 'Offer to help',
        introduce_her: 'Introduction',
        ask_bridge: 'Introduction',
      };
      const bodies = {
        ask_her_circle: `${givenName(user.name)} asked you to introduce them to ${givenName(toName)}${reason ? `: “${reason}”` : '.'}`,
        offer_help: `${givenName(user.name)} offered to help${reason ? `: ${reason}` : '.'}`,
        introduce_her: `${givenName(user.name)} would like to introduce you to ${givenName(toName)}${reason ? `: “${reason}”` : '.'}`,
        ask_bridge: `${givenName(user.name)} asked you to introduce them to ${givenName(toName)}${reason ? `: “${reason}”` : '.'}`,
      };
      await insertNotification({
        userId: notifyUserId,
        title: titles[kind] || 'Intro',
        body: bodies[kind] || '',
        personId: user.id,
        action: 'intro',
        askId: id,
      });
    }

    res.json({ ok: true, id });
  } catch (err) {
    console.error(err);
    res.status(500).json({ ok: false, error: 'Could not create intro.' });
  }
});

app.get('/me/intros', async (req, res) => {
  try {
    const user = await userFromAuth(req);
    if (!user) return res.status(401).json({ ok: false, error: 'Unauthorized' });
    const { rows } = await query(
      `SELECT * FROM intro_requests
       WHERE user_id = $1 OR bridge_id = $1 OR to_id = $1 OR from_id = $1
       ORDER BY created_at DESC
       LIMIT 80`,
      [user.id]
    );
    const intros = rows.map((r) => {
      let viewerRole = 'requester';
      if (r.bridge_id === user.id) viewerRole = 'bridge';
      else if (r.kind === 'offer_help' && r.to_id === user.id) viewerRole = 'bridge';
      else if (r.to_id === user.id) viewerRole = 'target';
      else if (r.from_id === user.id || r.user_id === user.id) viewerRole = 'requester';

      let type = 'sent';
      if (viewerRole === 'bridge' || viewerRole === 'target') type = 'received';
      const revealed =
        r.status === 'accepted' || r.status === 'channel_open' || !!r.channel_revealed;
      const hideTarget =
        viewerRole === 'requester' && !!r.target_confidential && !revealed;
      return {
        id: r.id,
        type,
        kind: r.kind,
        fromName: r.from_name,
        fromId: r.from_id,
        toName: hideTarget ? 'Confidential' : r.to_name,
        toId: r.to_id,
        bridgeName: r.bridge_name,
        bridgeId: r.bridge_id,
        reason: r.reason || '',
        bridgeNote: r.bridge_note || '',
        targetNote: r.target_note || '',
        mutual: r.mutual,
        status: r.status,
        channelRevealed: r.channel_revealed,
        targetConfidential: r.target_confidential,
        viewerRole,
        createdAt: r.created_at ? new Date(r.created_at).getTime() : undefined,
      };
    });
    res.json({ ok: true, intros });
  } catch (err) {
    console.error(err);
    res.status(500).json({ ok: false, error: 'Intros failed.' });
  }
});

function givenName(full) {
  return String(full || '').trim().split(/\s+/)[0] || 'Someone';
}

app.post('/intros/:id/respond', async (req, res) => {
  try {
    const user = await userFromAuth(req);
    if (!user) return res.status(401).json({ ok: false, error: 'Unauthorized' });
    const action = String(req.body.action || '');
    const { rows } = await query(`SELECT * FROM intro_requests WHERE id = $1`, [req.params.id]);
    const intro = rows[0];
    if (!intro) return res.status(404).json({ ok: false, error: 'Not found' });

    const isBridge = intro.bridge_id === user.id || (intro.kind === 'offer_help' && intro.to_id === user.id);
    const isTarget = intro.to_id === user.id;

    if (action === 'decline') {
      const isRequester = intro.from_id === user.id || intro.user_id === user.id;
      if (!isBridge && !isTarget && !isRequester) {
        return res.status(403).json({ ok: false, error: 'Only people on this intro can decline.' });
      }
      // Once the channel is open, don’t let a third party (or stale tap) kill messaging.
      if (['channel_open', 'accepted', 'declined'].includes(intro.status)) {
        return res.status(400).json({ ok: false, error: 'This intro can’t be declined anymore.' });
      }
      await query(
        `UPDATE intro_requests SET status = 'declined' WHERE id = $1 AND status NOT IN ('channel_open','accepted','declined')`,
        [intro.id]
      );
      const notifyIds = [intro.from_id, intro.bridge_id, intro.to_id].filter(
        (id) => id && id !== user.id
      );
      for (const nid of [...new Set(notifyIds)]) {
        await insertNotification({
          userId: nid,
          title: 'Introduction declined',
          body: isTarget
            ? `${givenName(user.name)} declined the introduction.`
            : `${givenName(user.name)} declined to make the introduction.`,
          personId: user.id,
          action: 'intro',
          askId: intro.id,
        });
      }
      return res.json({ ok: true, status: 'declined' });
    }

    if (action === 'accept' && isBridge && intro.status === 'pending') {
      const noteCheck = validateIntroNote(req.body.note || req.body.bridgeNote || '');
      if (!noteCheck.ok) return res.status(400).json({ ok: false, error: noteCheck.error });
      const bridgeNote = noteCheck.note;
      const noteSuffix = bridgeNote ? `: “${bridgeNote}”` : '';

      if (intro.kind === 'offer_help') {
        await query(
          `UPDATE intro_requests SET status = 'accepted', bridge_note = $2 WHERE id = $1`,
          [intro.id, bridgeNote]
        );
        if (intro.from_id) {
          await insertNotification({
            userId: intro.from_id,
            title: 'Offer accepted',
            body: `${givenName(user.name)} accepted your offer${noteSuffix}.`,
            personId: user.id,
            action: 'intro',
            askId: intro.id,
          });
        }
        return res.json({ ok: true, status: 'accepted' });
      }
      // Bridge accepted → ask target to share channel (not a Circle connection)
      await query(
        `UPDATE intro_requests SET status = 'awaiting_target', bridge_note = $2 WHERE id = $1`,
        [intro.id, bridgeNote]
      );
      await insertNotification({
        userId: intro.to_id,
        title: 'Introduction',
        body: `${givenName(user.name)} would like to introduce you to ${givenName(intro.from_name)}${noteSuffix}.`,
        personId: intro.from_id,
        action: 'intro',
        askId: intro.id,
      });
      if (intro.from_id) {
        await insertNotification({
          userId: intro.from_id,
          title: 'Introduction',
          body: `${givenName(user.name)} agreed to introduce you to ${
            intro.target_confidential ? 'them' : givenName(intro.to_name)
          }${noteSuffix}.`,
          personId: intro.to_id,
          action: 'intro',
          askId: intro.id,
        });
      }
      return res.json({ ok: true, status: 'awaiting_target' });
    }

    if (action === 'accept' && isTarget && intro.status === 'awaiting_target') {
      const noteCheck = validateIntroNote(req.body.note || req.body.targetNote || '');
      if (!noteCheck.ok) return res.status(400).json({ ok: false, error: noteCheck.error });
      const targetNote = noteCheck.note;
      const thanksSuffix = targetNote ? `: “${targetNote}”` : '';

      await query(
        `UPDATE intro_requests
         SET status = 'channel_open', channel_revealed = TRUE, target_note = $2
         WHERE id = $1`,
        [intro.id, targetNote]
      );
      const requesterId = intro.from_id || intro.user_id;
      const asker = givenName(intro.from_name);
      const who = givenName(intro.to_name);
      if (requesterId && requesterId !== user.id) {
        await insertNotification({
          userId: requesterId,
          title: 'Introduction',
          body: `${who} accepted your intro${thanksSuffix}.`,
          personId: intro.to_id,
          action: 'note',
          askId: intro.id,
        });
      }
      if (
        intro.bridge_id &&
        intro.bridge_id !== user.id &&
        intro.bridge_id !== requesterId
      ) {
        await insertNotification({
          userId: intro.bridge_id,
          title: 'Introduction',
          body: targetNote
            ? `${who} opened Pulse with ${asker}${thanksSuffix}.`
            : `You linked ${asker} to ${who}.`,
          personId: intro.to_id,
          action: 'intro',
          askId: intro.id,
        });
      }
      return res.json({ ok: true, status: 'channel_open', channelRevealed: true });
    }

    return res.status(400).json({ ok: false, error: 'Invalid action for this intro.' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ ok: false, error: 'Respond failed.' });
  }
});

app.put('/me/profile', async (req, res) => {
  try {
    const user = await userFromAuth(req);
    if (!user) return res.status(401).json({ ok: false, error: 'Unauthorized' });
    const b = req.body && typeof req.body === 'object' ? req.body : {};
    const has = (k) => Object.prototype.hasOwnProperty.call(b, k);

    const { sanitizeProfileBody } = await import('./profileFields.js');
    const cleaned = sanitizeProfileBody(b);
    if (!cleaned.ok) {
      return res.status(400).json({ ok: false, error: cleaned.error });
    }
    const f = cleaned.fields;

    const name = has('name') ? f.name ?? null : null;
    const location = has('location') ? f.location ?? null : null;
    const profession = has('profession') ? f.profession ?? null : null;
    const company = has('company') ? f.company ?? null : null;
    const linkedinHandle = has('linkedinHandle') || has('linkedin_handle')
      ? f.linkedinHandle ?? ''
      : null;
    const pronouns = has('pronouns') ? f.pronouns ?? null : null;
    const bio = has('bio') ? f.bio ?? null : null;
    const photo = has('photo') ? f.photo ?? null : null;
    const interests = has('interests') ? f.interests ?? [] : null;
    const openTo = has('openTo') || has('open_to') ? normalizeOpenTo(f.openTo ?? '') : null;
    const dateOfBirth =
      has('dateOfBirth') || has('date_of_birth') || has('dob') ? f.dateOfBirth ?? null : null;
    const privacy = b.privacy && typeof b.privacy === 'object' ? b.privacy : null;

    await query(
      `UPDATE profiles
       SET name = COALESCE($2, name),
           location = COALESCE($3, location),
           profession = COALESCE($4, profession),
           company = COALESCE($5, company),
           linkedin_handle = COALESCE($6, linkedin_handle),
           pronouns = COALESCE($7, pronouns),
           bio = COALESCE($8, bio),
           photo = COALESCE($9, photo),
           interests = COALESCE($10::jsonb, interests),
           privacy = COALESCE($11::jsonb, privacy),
           open_to = COALESCE($12, open_to),
           date_of_birth = COALESCE($13, date_of_birth),
           updated_at = NOW()
       WHERE user_id = $1`,
      [
        user.id,
        name,
        location,
        profession,
        company,
        linkedinHandle,
        pronouns,
        bio,
        photo,
        interests ? JSON.stringify(interests) : null,
        privacy ? JSON.stringify(privacy) : null,
        openTo,
        dateOfBirth,
      ]
    );

    // Circle Pulse only — clear any legacy WhatsApp / iMessage / email preference.
    if (name || has('contactChannel') || has('channel') || has('contactHandle') || has('credential')) {
      const first = f.firstName || (name ? name.split(/\s+/)[0] || '' : null);
      const last = f.lastName || (name ? name.split(/\s+/).slice(1).join(' ') : null);
      await query(
        `UPDATE users
         SET name = COALESCE($2, name),
             first_name = COALESCE($3, first_name),
             last_name = COALESCE($4, last_name),
             channel = 'mycircle',
             credential = ''
         WHERE id = $1`,
        [user.id, name, first, last]
      );
    }

    const { rows } = await query(`SELECT * FROM profiles WHERE user_id = $1`, [user.id]);
    res.json({ ok: true, profile: rows[0] });
  } catch (err) {
    console.error(err);
    res.status(500).json({ ok: false, error: 'Could not save profile.' });
  }
});

/** App Store 5.1.1(v) — in-app account deletion. */
app.delete('/me', async (req, res) => {
  try {
    const user = await userFromAuth(req);
    if (!user) return res.status(401).json({ ok: false, error: 'Unauthorized' });
    const id = user.id;
    await withTransaction(async (tx) => {
      await tx(`DELETE FROM note_messages WHERE from_id = $1`, [id]);
      await tx(`DELETE FROM note_threads WHERE a_id = $1 OR b_id = $1`, [id]);
      await tx(
        `DELETE FROM intro_requests
         WHERE user_id = $1 OR from_id = $1 OR to_id = $1 OR bridge_id = $1`,
        [id]
      );
      await tx(`DELETE FROM connections WHERE user_id = $1 OR person_id = $1`, [id]);
      await tx(`DELETE FROM known_links WHERE user_id = $1 OR person_id = $1`, [id]);
      await tx(`DELETE FROM known_pending WHERE user_id = $1`, [id]);
      await tx(`DELETE FROM notifications WHERE person_id = $1`, [id]);
      await tx(
        `DELETE FROM invite_rewards WHERE inviter_id = $1 OR invitee_id = $1`,
        [id]
      );
      await tx(`UPDATE analytics_events SET user_id = NULL WHERE user_id = $1`, [id]);
      await tx(`DELETE FROM users WHERE id = $1`, [id]);
    });
    res.json({ ok: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ ok: false, error: 'Could not delete account.' });
  }
});

/** Dedicated privacy update — merges into profiles.privacy JSON. */
app.put('/me/privacy', async (req, res) => {
  try {
    const user = await userFromAuth(req);
    if (!user) return res.status(401).json({ ok: false, error: 'Unauthorized' });
    const incoming = req.body && typeof req.body === 'object' ? req.body : {};
    const allowed = [
      'showProfession',
      'showLocation',
      'showInterests',
      'allowFoFDiscovery',
      'allowIntroRequests',
      'allowMakeIntros',
      'shareProfessionalConnections',
      'ghostToSecond',
      'allowWrites',
      'allowPulseLink',
    ];
    const patch = {};
    for (const k of allowed) {
      if (typeof incoming[k] === 'boolean') patch[k] = incoming[k];
    }
    const { rows: cur } = await query(`SELECT privacy FROM profiles WHERE user_id = $1`, [
      user.id,
    ]);
    const prev =
      cur[0]?.privacy && typeof cur[0].privacy === 'object'
        ? cur[0].privacy
        : (() => {
            try {
              return JSON.parse(cur[0]?.privacy || '{}');
            } catch {
              return {};
            }
          })();
    const next = { ...prev, ...patch };
    await query(
      `UPDATE profiles SET privacy = $2::jsonb, updated_at = NOW() WHERE user_id = $1`,
      [user.id, JSON.stringify(next)]
    );
    if (typeof patch.allowPulseLink === 'boolean') {
      await syncPulseLinkForPrivacy(user.id, patch.allowPulseLink === true);
    }
    res.json({ ok: true, privacy: next });
  } catch (err) {
    console.error(err);
    res.status(500).json({ ok: false, error: 'Privacy update failed.' });
  }
});

/** Match device contact emails/phones to existing Circle users (for Know them). */
app.post('/contacts/match', async (req, res) => {
  try {
    const user = await userFromAuth(req);
    if (!user) return res.status(401).json({ ok: false, error: 'Unauthorized' });
    const emails = Array.isArray(req.body.emails)
      ? req.body.emails
          .map((e) => String(e || '').trim().toLowerCase())
          .filter((e) => e.includes('@'))
          .slice(0, 200)
      : [];
    const phones = Array.isArray(req.body.phones)
      ? [
          ...new Set(
            req.body.phones
              .map((p) => knownPhoneKey(p))
              .filter((p) => p.length >= 10)
          ),
        ].slice(0, 200)
      : [];
    if (!emails.length && !phones.length) return res.json({ ok: true, matches: [] });

    const matches = [];
    if (emails.length) {
      const { rows } = await query(
        `SELECT id, name, email, phone FROM users
         WHERE LOWER(email) = ANY($1::text[])
           AND id <> $2
         LIMIT 200`,
        [emails, user.id]
      );
      for (const r of rows) {
        matches.push({
          userId: r.id,
          name: r.name,
          email: String(r.email || '').toLowerCase(),
          phoneKey: knownPhoneKey(r.phone || ''),
        });
      }
    }
    if (phones.length) {
      const { rows } = await query(
        `SELECT id, name, phone FROM users
         WHERE id <> $1
           AND RIGHT(REGEXP_REPLACE(COALESCE(phone, ''), '\\D', '', 'g'), 10) = ANY($2::text[])
         LIMIT 200`,
        [user.id, phones]
      );
      for (const r of rows) {
        const key = knownPhoneKey(r.phone || '');
        if (!key) continue;
        if (matches.some((m) => m.userId === r.id)) continue;
        matches.push({
          userId: r.id,
          name: r.name,
          phoneKey: key,
        });
      }
    }
    const matchedIds = matches.map((m) => m.userId);
    const addedYou = new Set();
    if (matchedIds.length) {
      const { rows } = await query(
        `SELECT k.user_id
         FROM known_links k
         WHERE k.person_id = $1
           AND k.user_id = ANY($2::text[])
           AND NOT EXISTS (
             SELECT 1 FROM known_links mine
             WHERE mine.user_id = $1 AND mine.person_id = k.user_id
           )
           AND NOT EXISTS (
             SELECT 1 FROM connections c
             WHERE c.user_id = $1 AND c.person_id = k.user_id
           )`,
        [user.id, matchedIds]
      );
      for (const r of rows) addedYou.add(r.user_id);
    }
    for (const m of matches) m.addedYou = addedYou.has(m.userId);
    res.json({ ok: true, matches });
  } catch (err) {
    console.error(err);
    res.status(500).json({ ok: false, error: 'Contact match failed.' });
  }
});

/** People who put you in Known that you haven't added back (and aren't in Circle with). */
app.get('/me/known-by', async (req, res) => {
  try {
    const user = await userFromAuth(req);
    if (!user) return res.status(401).json({ ok: false, error: 'Unauthorized' });
    const { rows } = await query(
      `SELECT u.id, u.name, u.phone
       FROM known_links k
       JOIN users u ON u.id = k.user_id
       WHERE k.person_id = $1
         AND NOT EXISTS (
           SELECT 1 FROM known_links mine
           WHERE mine.user_id = $1 AND mine.person_id = k.user_id
         )
         AND NOT EXISTS (
           SELECT 1 FROM connections c
           WHERE c.user_id = $1 AND c.person_id = k.user_id
         )
       ORDER BY k.created_at DESC NULLS LAST
       LIMIT 200`,
      [user.id]
    );
    res.json({
      ok: true,
      people: rows.map((r) => ({
        userId: r.id,
        name: r.name,
        phoneKey: knownPhoneKey(r.phone || ''),
      })),
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ ok: false, error: 'Could not load who added you.' });
  }
});

/** Soft-Known: link to an existing user, or pending by phone until they join. */
/** Personal app-invite code (not Circle QR). */
app.get('/referral', async (req, res) => {
  try {
    const user = await userFromAuth(req);
    if (!user) return res.status(401).json({ ok: false, error: 'Unauthorized' });
    const code = await getOrCreateReferralCode(user.id);
    if (!code) return res.status(500).json({ ok: false, error: 'Could not mint invite.' });
    res.json({ ok: true, code });
  } catch (err) {
    console.error(err);
    res.status(500).json({ ok: false, error: 'Referral lookup failed.' });
  }
});

app.post('/referral/apply', async (req, res) => {
  try {
    const user = await userFromAuth(req);
    if (!user) return res.status(401).json({ ok: false, error: 'Unauthorized' });
    const result = await applyReferral({
      joinerId: user.id,
      code: req.body.code || req.body.referralCode,
    });
    if (!result.ok) return res.status(result.status || 400).json({ ok: false, error: result.error });
    res.json({
      ok: true,
      inviter: result.inviter,
      alreadyConnected: !!result.alreadyConnected,
      connected: !!result.connected || !!result.alreadyConnected,
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ ok: false, error: 'Could not apply invite.' });
  }
});

app.post('/known', async (req, res) => {
  try {
    const user = await userFromAuth(req);
    if (!user) return res.status(401).json({ ok: false, error: 'Unauthorized' });
    const personId = String(req.body.personId || '').trim();
    const phone = String(req.body.phone || '').trim();
    const name = String(req.body.name || '').trim();
    if (personId && personId !== user.id) {
      const exists = await query(`SELECT id, name FROM users WHERE id = $1`, [personId]);
      if (!exists.rows[0]) {
        return res.status(404).json({ ok: false, error: 'That person isn’t on Circle.' });
      }
      if (await areConnected(user.id, personId)) {
        return res.json({ ok: true, mode: 'circle', personId, alreadyConnected: true });
      }
      const knownHit = await query(
        `SELECT 1 FROM known_links WHERE user_id = $1 AND person_id = $2 LIMIT 1`,
        [user.id, personId]
      );
      if (knownHit.rows[0]) {
        return res.json({
          ok: true,
          mode: 'link',
          personId,
          name: exists.rows[0].name,
          alreadyKnown: true,
        });
      }
      await addKnownLink(user.id, personId);
      const promo = await promoteMutualKnown(user.id, personId);
      if (promo.connected) {
        return res.json({
          ok: true,
          mode: 'circle',
          personId,
          name: exists.rows[0].name,
          mutualKnown: !!promo.mutualKnown,
          alreadyConnected: !!promo.alreadyConnected,
        });
      }
      return res.json({ ok: true, mode: 'link', personId, name: exists.rows[0].name });
    }
    const key = knownPhoneKey(phone);
    if (key.length < 10) {
      return res.status(400).json({ ok: false, error: 'Need a Circle member or a phone number.' });
    }
    // If they already signed up, link immediately (SQL phone key — no full table scan).
    const { rows } = await query(
      `SELECT id, name FROM users
       WHERE id <> $1
         AND RIGHT(REGEXP_REPLACE(COALESCE(phone, ''), '\\D', '', 'g'), 10) = $2
       LIMIT 1`,
      [user.id, key]
    );
    const hit = rows[0];
    if (hit) {
      if (await areConnected(user.id, hit.id)) {
        return res.json({
          ok: true,
          mode: 'circle',
          personId: hit.id,
          name: hit.name,
          alreadyConnected: true,
        });
      }
      const knownHit = await query(
        `SELECT 1 FROM known_links WHERE user_id = $1 AND person_id = $2 LIMIT 1`,
        [user.id, hit.id]
      );
      if (knownHit.rows[0]) {
        return res.json({
          ok: true,
          mode: 'link',
          personId: hit.id,
          name: hit.name,
          alreadyKnown: true,
        });
      }
      await addKnownLink(user.id, hit.id);
      const promo = await promoteMutualKnown(user.id, hit.id);
      if (promo.connected) {
        return res.json({
          ok: true,
          mode: 'circle',
          personId: hit.id,
          name: hit.name,
          mutualKnown: !!promo.mutualKnown,
          alreadyConnected: !!promo.alreadyConnected,
        });
      }
      return res.json({ ok: true, mode: 'link', personId: hit.id, name: hit.name });
    }
    const pendingHit = await query(
      `SELECT 1 FROM known_pending WHERE user_id = $1 AND phone_key = $2 LIMIT 1`,
      [user.id, key]
    );
    if (pendingHit.rows[0]) {
      return res.json({ ok: true, mode: 'pending', phoneKey: key, alreadyKnown: true });
    }
    await addKnownPending(user.id, phone, name);
    return res.json({ ok: true, mode: 'pending', phoneKey: key });
  } catch (err) {
    console.error(err);
    res.status(500).json({ ok: false, error: 'Could not save Known.' });
  }
});

app.delete('/known/:personId', async (req, res) => {
  try {
    const user = await userFromAuth(req);
    if (!user) return res.status(401).json({ ok: false, error: 'Unauthorized' });
    const personId = String(req.params.personId || '').trim();
    if (!personId || personId === user.id) {
      return res.status(400).json({ ok: false, error: 'Cannot remove that person.' });
    }
    const localOnly = personId.startsWith('contact:') || personId.startsWith('invite:');
    if (!localOnly) {
      await query(`DELETE FROM known_links WHERE user_id = $1 AND person_id = $2`, [
        user.id,
        personId,
      ]);
    }
    const phoneKey = knownPhoneKey(String(req.query.phone || req.body?.phone || ''));
    if (phoneKey.length >= 10) {
      await query(`DELETE FROM known_pending WHERE user_id = $1 AND phone_key = $2`, [
        user.id,
        phoneKey,
      ]);
    }
    res.json({ ok: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ ok: false, error: 'Could not remove from Known.' });
  }
});

app.get('/known/pending', async (req, res) => {
  try {
    const user = await userFromAuth(req);
    if (!user) return res.status(401).json({ ok: false, error: 'Unauthorized' });
    const pending = await listKnownPending(user.id);
    res.json({ ok: true, pending });
  } catch (err) {
    console.error(err);
    res.status(500).json({ ok: false, error: 'Could not load pending Known.' });
  }
});

/**
 * LinkedIn-style profile match via OpenAI (confirm-before-save on client).
 * Auth preferred; also allowed during setup when API is configured.
 */
app.post('/profile/linkedin-lookup', async (req, res) => {
  try {
    // Prefer authed users; allow anonymous during onboarding when key is set.
    const user = await userFromAuth(req);
    if (!user && !process.env.OPENAI_API_KEY) {
      return res.status(503).json({
        ok: false,
        error: 'LinkedIn lookup is not configured yet (missing OPENAI_API_KEY).',
      });
    }
    const result = await lookupLinkedInMatches({
      firstName: req.body.firstName,
      lastName: req.body.lastName,
      profession: req.body.profession,
      location: req.body.location,
      company: req.body.company,
    });
    res.json({ ok: true, ...result });
  } catch (err) {
    console.error(err);
    const code = err?.code || 'LOOKUP_FAILED';
    const status = code === 'NO_OPENAI_KEY' ? 503 : code === 'BAD_INPUT' ? 400 : 500;
    res.status(status).json({ ok: false, error: err.message || 'Lookup failed.', code });
  }
});

app.get('/me/notifications', async (req, res) => {
  const user = await userFromAuth(req);
  if (!user) return res.status(401).json({ ok: false, error: 'Unauthorized' });
  const { rows } = await query(
    `SELECT * FROM notifications WHERE user_id = $1 ORDER BY created_at DESC LIMIT 50`,
    [user.id]
  );
  res.json({ ok: true, notifications: rows });
});

app.delete('/me/notifications', async (req, res) => {
  try {
    const user = await userFromAuth(req);
    if (!user) return res.status(401).json({ ok: false, error: 'Unauthorized' });
    await query(`DELETE FROM notifications WHERE user_id = $1`, [user.id]);
    res.json({ ok: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ ok: false, error: 'Could not clear updates.' });
  }
});

app.delete('/me/notifications/:id', async (req, res) => {
  try {
    const user = await userFromAuth(req);
    if (!user) return res.status(401).json({ ok: false, error: 'Unauthorized' });
    const id = String(req.params.id || '').trim();
    if (!id) return res.status(400).json({ ok: false, error: 'Missing update.' });
    await query(`DELETE FROM notifications WHERE user_id = $1 AND id = $2`, [user.id, id]);
    res.json({ ok: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ ok: false, error: 'Could not clear update.' });
  }
});

app.post('/me/notifications/read', async (req, res) => {
  try {
    const user = await userFromAuth(req);
    if (!user) return res.status(401).json({ ok: false, error: 'Unauthorized' });
    await query(`UPDATE notifications SET unread = FALSE WHERE user_id = $1 AND unread = TRUE`, [
      user.id,
    ]);
    res.json({ ok: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ ok: false, error: 'Could not mark notifications read.' });
  }
});

/** Notification toggles — persisted and honored by remote push. */
app.put('/me/notification-settings', async (req, res) => {
  try {
    const user = await userFromAuth(req);
    if (!user) return res.status(401).json({ ok: false, error: 'Unauthorized' });
    const incoming = req.body && typeof req.body === 'object' ? req.body : {};
    const notificationPrefs = await saveNotificationPrefs(user.id, incoming);
    res.json({ ok: true, notificationPrefs });
  } catch (err) {
    console.error(err);
    res.status(500).json({ ok: false, error: 'Could not save notification settings.' });
  }
});

/** Register Expo push token for remote Pulse / intro alerts. */
app.post('/me/push-token', async (req, res) => {
  try {
    const user = await userFromAuth(req);
    if (!user) return res.status(401).json({ ok: false, error: 'Unauthorized' });
    const token = String(req.body.token || '').trim();
    const platform = String(req.body.platform || '').trim();
    const result = await upsertPushToken(user.id, token, platform);
    if (!result.ok) return res.status(400).json(result);
    res.json({ ok: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ ok: false, error: 'Could not save push token.' });
  }
});

app.delete('/me/push-token', async (req, res) => {
  try {
    const user = await userFromAuth(req);
    if (!user) return res.status(401).json({ ok: false, error: 'Unauthorized' });
    const token = String(req.body.token || '').trim();
    await removePushToken(user.id, token);
    res.json({ ok: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ ok: false, error: 'Could not clear push token.' });
  }
});

app.get('/auth/otp/status', (_req, res) => {
  res.json({ ok: true, ...smsProviderStatus() });
});

async function handleOtpSend(req, res) {
  try {
    const purpose = String(req.body.purpose || 'login').toLowerCase();
    if (!['signup', 'login', 'recovery'].includes(purpose)) {
      return res.status(400).json({ ok: false, error: 'Invalid OTP purpose.' });
    }
    const phoneE164 = toE164(req.body.phone);
    const d = phoneDigits(phoneE164);
    if (d.length < 10 || d.length > 15) {
      return res.status(400).json({ ok: false, error: 'Enter a valid phone number.' });
    }
    const email = String(req.body.email || '').trim().toLowerCase();

    if (purpose === 'login' || purpose === 'recovery') {
      const national10 = phoneE164.startsWith('+1') && d.length === 11 ? d.slice(1) : '';
      const { rows } = await query(
        `SELECT id FROM users
         WHERE phone = $1 OR phone = $2 OR phone = $3
            OR credential = $1 OR credential = $2 OR credential = $3
         LIMIT 1`,
        [phoneE164, d, national10 || null]
      );
      if (!rows.length) {
        return res.status(404).json({ ok: false, error: 'No account for that phone number.' });
      }
    }

    const sent = await sendOtp({ phoneE164, purpose });
    const expires = new Date(Date.now() + 10 * 60 * 1000);
    // Messages API: hash our generated code. Verify mode: Twilio holds the code.
    const plainCode = sent.code || null;
    const codeHash = plainCode ? hashOtpCode(plainCode, phoneE164) : null;

    await query(
      `INSERT INTO phone_otps (phone, purpose, code_hash, provider, attempts, email, expires_at)
       VALUES ($1,$2,$3,$4,0,$5,$6)
       ON CONFLICT (phone) DO UPDATE SET
         purpose = EXCLUDED.purpose,
         code_hash = EXCLUDED.code_hash,
         provider = EXCLUDED.provider,
         attempts = 0,
         email = EXCLUDED.email,
         expires_at = EXCLUDED.expires_at,
         created_at = NOW()`,
      [phoneE164, purpose, codeHash, sent.mode, email, expires.toISOString()]
    );

    if (email) {
      console.log(`[otp] also deliver to email ${email} for ${phoneE164} (${purpose})`);
    }

    res.json({
      ok: true,
      message: sent.message,
      deliveredTo: email ? ['phone', 'email'] : ['phone'],
      provider: sent.mode,
    });
  } catch (err) {
    console.error('otp send', err);
    const message = err.message || 'Could not send code.';
    const invalidTo = /cannot receive a text|invalid parameter/i.test(message);
    res.status(invalidTo ? 400 : 500).json({ ok: false, error: message });
  }
}

async function handleOtpVerify(req, res) {
  try {
    const phoneE164 = toE164(req.body.phone);
    const code = phoneDigits(req.body.code);
    if (code.length !== 6) {
      return res.status(400).json({ ok: false, error: 'Enter the 6-digit code.' });
    }
    const { rows } = await query(`SELECT * FROM phone_otps WHERE phone = $1`, [phoneE164]);
    const row = rows[0];
    if (!row) {
      return res.status(400).json({ ok: false, error: 'No active code for this number. Resend.' });
    }
    if (Date.parse(row.expires_at) < Date.now()) {
      await query(`DELETE FROM phone_otps WHERE phone = $1`, [phoneE164]);
      return res.status(400).json({ ok: false, error: 'That code expired. Resend a new one.' });
    }
    if (row.attempts >= 8) {
      await query(`DELETE FROM phone_otps WHERE phone = $1`, [phoneE164]);
      return res.status(400).json({ ok: false, error: 'Too many attempts. Resend a new code.' });
    }

    await query(`UPDATE phone_otps SET attempts = attempts + 1 WHERE phone = $1`, [phoneE164]);

    let approved = false;
    if (row.provider === 'twilio_verify') {
      approved = Boolean(await checkTwilioVerify({ phoneE164, code }));
    } else if (row.code_hash) {
      approved = hashOtpCode(code, phoneE164) === row.code_hash;
    }

    if (!approved) {
      return res.status(401).json({ ok: false, error: 'Incorrect code. Try again.' });
    }

    const purpose = row.purpose;
    await query(`DELETE FROM phone_otps WHERE phone = $1`, [phoneE164]);

    if (purpose === 'signup') {
      // Keep a short-lived marker so /auth/signup cannot skip SMS verification.
      const gateExpires = new Date(Date.now() + 15 * 60 * 1000);
      await query(
        `INSERT INTO phone_otps (phone, purpose, code_hash, provider, attempts, email, expires_at)
         VALUES ($1,'signup_verified',NULL,'twilio_verify',0,'',$2)
         ON CONFLICT (phone) DO UPDATE SET
           purpose = 'signup_verified',
           code_hash = NULL,
           provider = 'twilio_verify',
           attempts = 0,
           email = '',
           expires_at = EXCLUDED.expires_at,
           created_at = NOW()`,
        [phoneE164, gateExpires.toISOString()]
      );
      return res.json({ ok: true, purpose, verified: true });
    }

    const d = phoneDigits(phoneE164);
    const national10 = phoneE164.startsWith('+1') && d.length === 11 ? d.slice(1) : '';
    const users = await query(
      `SELECT * FROM users
       WHERE phone = $1 OR phone = $2 OR phone = $3
          OR credential = $1 OR credential = $2 OR credential = $3
       LIMIT 1`,
      [phoneE164, d, national10 || null]
    );
    const user = users.rows[0];
    if (!user) {
      return res.status(404).json({ ok: false, error: 'No account for that phone number.' });
    }
    if (!user.phone || phoneDigits(user.phone) !== d) {
      await query(`UPDATE users SET phone = $1 WHERE id = $2`, [phoneE164, user.id]);
    }
    const password = String(req.body.password || '');
    if (password) {
      if (!passwordMeetsPolicy(password)) {
        return res.status(400).json({ ok: false, error: PASSWORD_REJECTED });
      }
      await query(`UPDATE users SET password_hash = $1 WHERE id = $2`, [
        hashPassword(password, user.id),
        user.id,
      ]);
    }
    const token = await createSession(user.id);
    res.json({ ok: true, purpose, token, user: publicUser({ ...user, phone: phoneE164 }) });
  } catch (err) {
    console.error('otp verify', err);
    res.status(500).json({ ok: false, error: err.message || 'Verification failed.' });
  }
}

app.post('/auth/otp/send', handleOtpSend);
app.post('/auth/otp/verify', handleOtpVerify);
/** Password-reset / recovery OTP — same reusable sendOtp path as signup. */
app.post('/auth/forgot-otp', async (req, res) => {
  req.body.purpose = 'recovery';
  return handleOtpSend(req, res);
});
app.post('/auth/password-reset/otp', async (req, res) => {
  req.body.purpose = 'recovery';
  return handleOtpSend(req, res);
});
app.post('/auth/reset-otp', async (req, res) => {
  // Always require a real OTP verify — the old code:'verified' shortcut was an auth bypass.
  req.body.purpose = 'recovery';
  return handleOtpVerify(req, res);
});

app.post('/auth/forgot', async (req, res) => {
  const email = String(req.body.email || '').trim().toLowerCase();
  const message =
    'If that email has a Circle account, use phone one-time code sign-in for now. Email reset is not enabled yet.';
  if (!email.includes('@')) return res.status(400).json({ ok: false, error: 'Enter a valid email.' });
  // Do not create or return reset tokens until SMTP exists — demoToken was an account takeover.
  return res.json({ ok: true, message });
});

app.post('/auth/reset', async (req, res) => {
  const token = String(req.body.token || '').trim();
  const password = String(req.body.password || '');
  if (!passwordMeetsPolicy(password)) {
    return res.status(400).json({ ok: false, error: PASSWORD_REJECTED });
  }
  const { rows } = await query(
    `SELECT * FROM password_resets WHERE token = $1 AND expires_at > NOW()`,
    [token]
  );
  const reset = rows[0];
  if (!reset) return res.status(400).json({ ok: false, error: 'Reset code expired or invalid.' });
  const users = await query(`SELECT * FROM users WHERE email = $1`, [reset.email]);
  const user = users.rows[0];
  if (!user) return res.status(400).json({ ok: false, error: 'Account not found.' });
  await query(`UPDATE users SET password_hash = $1 WHERE id = $2`, [
    hashPassword(password, user.id),
    user.id,
  ]);
  await query(`DELETE FROM password_resets WHERE token = $1`, [token]);
  res.json({ ok: true });
});

async function boot() {
  if (!process.env.DATABASE_URL) {
    console.error('DATABASE_URL is required');
    process.exit(1);
  }
  // Each schema step gets a deadline and a log line, so a stuck step names itself in Render
  // logs and the process exits (Render retries) instead of hanging the health check.
  const step = async (name, fn) => {
    console.log(`boot: ${name}…`);
    let timer;
    const deadline = new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error(`boot step "${name}" timed out`)), BOOT_STEP_MS);
    });
    try {
      await Promise.race([fn(), deadline]);
    } finally {
      clearTimeout(timer);
    }
  };
  await step('migrate', migrate);
  await step('connect tables', ensureConnectTables);
  await step('note tables', ensureNoteTables);
  await step('custom topic tables', ensureCustomTopicTables).catch((err) =>
    console.warn('custom topic tables', err)
  );
  await step('pulse link tables', ensurePulseLinkTables);
  await step('push tables', ensurePushTables).catch((err) => console.warn('push tables', err));
  await step('bug tables', ensureBugTables).catch((err) => console.warn('bug tables', err));
  app.listen(PORT, () => {
    console.log(`circle-api listening on ${PORT}`);
  });
  // Housekeeping runs after the server is up; it must never block the health check.
  void expireInactiveThreads().catch((err) => console.warn('expire notes', err));
  setInterval(() => {
    void expireInactiveThreads().catch(() => {});
  }, 60 * 60 * 1000);
  void healConnectionSymmetry().catch((err) => console.warn('heal connections', err));
}

const BOOT_STEP_MS = 60_000;

/** Running phrase — register live claim for current 30s bucket. */
app.post('/connect/phrase/mine', async (req, res) => {
  try {
    const user = await userFromAuth(req);
    if (!user) return res.status(401).json({ ok: false, error: 'Unauthorized' });
    const live = await registerLivePhrase(user);
    const pending = await listPendingForUser(user.id);
    res.json({ ok: true, ...live, pending });
  } catch (err) {
    console.error(err);
    res.status(500).json({ ok: false, error: 'Could not refresh phrase.' });
  }
});

app.post('/connect/phrase/activate', async (req, res) => {
  try {
    const user = await userFromAuth(req);
    if (!user) return res.status(401).json({ ok: false, error: 'Unauthorized' });
    const result = await activatePhrase({
      user,
      theirPhrase: req.body.theirPhrase,
      myName: req.body.myName || user.name,
    });
    if (!result.ok) return res.status(result.status || 400).json({ ok: false, error: result.error });
    res.json({
      ok: true,
      pending: result.pending || null,
      connected: !!result.connected,
      mutualKnown: !!result.mutualKnown,
      alreadyConnected: !!result.alreadyConnected,
      peer: result.peer || undefined,
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ ok: false, error: 'Phrase activate failed.' });
  }
});

app.post('/connect/phrase/confirm', async (req, res) => {
  try {
    const user = await userFromAuth(req);
    if (!user) return res.status(401).json({ ok: false, error: 'Unauthorized' });
    const result = await confirmPhrase({
      user,
      theirPhrase: req.body.theirPhrase,
      myName: req.body.myName || user.name,
    });
    if (!result.ok) return res.status(result.status || 400).json({ ok: false, error: result.error });
    res.json({ ok: true, pending: result.pending, peer: result.peer });
  } catch (err) {
    console.error(err);
    res.status(500).json({ ok: false, error: 'Phrase confirm failed.' });
  }
});

/** One-time invite token for link + QR (same burn/regenerate logic). */
app.get('/connect/invite', async (req, res) => {
  try {
    const user = await userFromAuth(req);
    if (!user) return res.status(401).json({ ok: false, error: 'Unauthorized' });
    const invite = await getActiveInviteToken(user);
    res.json({ ok: true, invite });
  } catch (err) {
    console.error(err);
    res.status(500).json({ ok: false, error: 'Invite lookup failed.' });
  }
});

app.post('/connect/invite/mint', async (req, res) => {
  try {
    const user = await userFromAuth(req);
    if (!user) return res.status(401).json({ ok: false, error: 'Unauthorized' });
    const invite = await mintInviteToken(user);
    res.json({ ok: true, invite });
  } catch (err) {
    console.error(err);
    res.status(500).json({ ok: false, error: 'Invite mint failed.' });
  }
});

app.post('/connect/invite/consume', async (req, res) => {
  try {
    const user = await userFromAuth(req);
    if (!user) return res.status(401).json({ ok: false, error: 'Unauthorized' });
    const result = await consumeInviteToken({ user, token: req.body.token });
    if (!result.ok) return res.status(result.status || 400).json({ ok: false, error: result.error });
    res.json({
      ok: true,
      peer: result.peer,
      method: result.method,
      status: result.status || 'connected',
      mutualKnown: !!result.mutualKnown,
      alreadyConnected: !!result.alreadyConnected,
      pendingId: result.pendingId || undefined,
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ ok: false, error: 'Invite redeem failed.' });
  }
});

app.post('/connect/invite/confirm', async (req, res) => {
  try {
    const user = await userFromAuth(req);
    if (!user) return res.status(401).json({ ok: false, error: 'Unauthorized' });
    const result = await confirmInvitePending({ user, pendingId: req.body.pendingId });
    if (!result.ok) return res.status(result.status || 400).json({ ok: false, error: result.error });
    res.json({
      ok: true,
      peer: result.peer,
      method: result.method,
      status: result.status,
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ ok: false, error: 'Invite confirm failed.' });
  }
});

app.get('/connect/invite/pending', async (req, res) => {
  try {
    const user = await userFromAuth(req);
    if (!user) return res.status(401).json({ ok: false, error: 'Unauthorized' });
    const pending = await listInvitePendingForOwner(user.id);
    res.json({ ok: true, pending });
  } catch (err) {
    console.error(err);
    res.status(500).json({ ok: false, error: 'Invite pending lookup failed.' });
  }
});

app.get('/notes', async (req, res) => {
  try {
    const user = await userFromAuth(req);
    if (!user) return res.status(401).json({ ok: false, error: 'Unauthorized' });
    const threads = await listThreads(user.id);
    res.json({ ok: true, threads });
  } catch (err) {
    console.error(err);
    res.status(500).json({ ok: false, error: 'Pulse failed.' });
  }
});

async function handlePulseLinkStatus(req, res) {
  try {
    const user = await userFromAuth(req);
    if (!user) return res.status(401).json({ ok: false, error: 'Unauthorized' });
    const status = await pulseLinkStatus(user.id);
    res.json({
      ok: true,
      enabled: !!status.enabled,
      token: status.token || null,
      code: status.token || null,
      used: status.used || 0,
      limit: status.limit || 5,
      spent: !!status.spent,
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ ok: false, error: 'Could not load Pulse link.' });
  }
}

async function handlePulseLinkRemint(req, res) {
  try {
    const user = await userFromAuth(req);
    if (!user) return res.status(401).json({ ok: false, error: 'Unauthorized' });
    const result = await remintPulseLink(user.id, req.body?.limit ?? req.body?.seats);
    if (!result.ok) {
      return res.status(400).json({ ok: false, error: result.error });
    }
    res.json({
      ok: true,
      enabled: true,
      token: result.token,
      code: result.token,
      used: result.used || 0,
      limit: result.limit || 5,
      spent: false,
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ ok: false, error: 'Could not refresh Pulse link.' });
  }
}

async function handlePulseLinkOpen(req, res) {
  try {
    const user = await userFromAuth(req);
    if (!user) return res.status(401).json({ ok: false, error: 'Unauthorized' });
    const code = String(req.body?.code || req.body?.token || req.body?.linkCode || '');
    const result = await openPulseLink({ senderId: user.id, token: code });
    if (!result.ok) {
      return res.status(400).json({
        ok: false,
        error: result.error,
        code: result.code || undefined,
      });
    }
    res.json({
      ok: true,
      peerId: result.peerId,
      peerName: result.peerName,
      linkId: result.linkId,
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ ok: false, error: 'Could not open Pulse link.' });
  }
}

// Client calls GET /me/pulse-link and POST /pulse-link/open. Aliases keep both prefixes valid.
app.get('/me/pulse-link', handlePulseLinkStatus);
app.get('/pulse-link', handlePulseLinkStatus);
app.post('/me/pulse-link/remint', handlePulseLinkRemint);
app.post('/pulse-link/remint', handlePulseLinkRemint);
app.post('/pulse-link/open', handlePulseLinkOpen);
app.post('/me/pulse-link/open', handlePulseLinkOpen);

app.post('/notes', async (req, res) => {
  try {
    const user = await userFromAuth(req);
    if (!user) return res.status(401).json({ ok: false, error: 'Unauthorized' });
    const peerId = String(req.body.peerId || '');
    const introId = req.body.introId ? String(req.body.introId) : '';
    const linkCode = String(req.body.linkCode || req.body.code || '').trim();
    const result = await openThread(user.id, peerId, introId, linkCode);
    if (!result.ok) {
      return res.status(400).json({
        ok: false,
        error: result.error,
        code: result.code || undefined,
      });
    }
    res.json({ ok: true, thread: result.thread });
  } catch (err) {
    console.error(err);
    res.status(500).json({ ok: false, error: 'Could not open note.' });
  }
});

app.get('/notes/:id', async (req, res) => {
  try {
    const user = await userFromAuth(req);
    if (!user) return res.status(401).json({ ok: false, error: 'Unauthorized' });
    const thread = await getThread(user.id, req.params.id);
    if (!thread) return res.status(404).json({ ok: false, error: 'Not found' });
    res.json({ ok: true, thread });
  } catch (err) {
    console.error(err);
    res.status(500).json({ ok: false, error: 'Note failed.' });
  }
});

app.post('/notes/:id/messages', async (req, res) => {
  try {
    const user = await userFromAuth(req);
    if (!user) return res.status(401).json({ ok: false, error: 'Unauthorized' });
    const result = await sendMessage(user.id, req.params.id, req.body.body || '');
    if (!result.ok) {
      return res.status(400).json({ ok: false, error: result.error, code: result.code });
    }
    res.json({ ok: true, thread: result.thread });
  } catch (err) {
    console.error(err);
    res.status(500).json({ ok: false, error: 'Could not send.' });
  }
});

/** Per-chat Open to — what I accept in this Pulse (defaults from profile). */
async function handleNoteOpenTo(req, res) {
  try {
    const user = await userFromAuth(req);
    if (!user) return res.status(401).json({ ok: false, error: 'Unauthorized' });
    const openTo = String(req.body.openTo ?? req.body.open_to ?? '');
    const result = await updateThreadOpenTo(user.id, req.params.id, openTo);
    if (!result.ok) return res.status(400).json({ ok: false, error: result.error });
    res.json({ ok: true, thread: result.thread });
  } catch (err) {
    console.error(err);
    res.status(500).json({ ok: false, error: 'Could not update topics.' });
  }
}
app.put('/notes/:id/open-to', handleNoteOpenTo);
app.post('/notes/:id/open-to', handleNoteOpenTo);

app.post('/notes/:id/gate-report', async (req, res) => {
  try {
    const user = await userFromAuth(req);
    if (!user) return res.status(401).json({ ok: false, error: 'Unauthorized' });
    const result = await reportGateMistake(user.id, req.params.id, {
      body: req.body.body || '',
      code: req.body.code || '',
      reason: req.body.reason || '',
    });
    if (!result.ok) return res.status(400).json({ ok: false, error: result.error });
    res.json({ ok: true, id: result.id });
  } catch (err) {
    console.error(err);
    res.status(500).json({ ok: false, error: 'Could not file report.' });
  }
});

/** Custom Open-to topics (behind PULSE_CUSTOM_TOPICS). */
function customTopicRoute(handler, failMsg) {
  return async (req, res) => {
    try {
      const user = await userFromAuth(req);
      if (!user) return res.status(401).json({ ok: false, error: 'Unauthorized' });
      const out = await handler(user, req);
      if (!out.ok) return res.status(out.status || 400).json(out);
      res.json(out);
    } catch (err) {
      console.error(err);
      res.status(500).json({ ok: false, error: failMsg });
    }
  };
}

app.get('/open-to/topics', customTopicRoute((user) => listMyTopics(user), 'Could not load topics.'));
app.post(
  '/open-to/topics/refine',
  customTopicRoute(async (user, req) => {
    if (!customTopicsEnabledFor(user)) return { ok: false, error: 'Not available yet.' };
    return refineTopic(req.body?.raw);
  }, 'Could not tidy that topic.')
);
app.post(
  '/open-to/topics',
  customTopicRoute((user, req) => createTopic(user, req.body || {}), 'Could not save topic.')
);
app.patch(
  '/open-to/topics/:id',
  customTopicRoute((user, req) => updateTopic(user, req.params.id, req.body || {}), 'Could not save topic.')
);
app.post(
  '/open-to/topics/:id/rules',
  customTopicRoute(
    (user, req) => appendRuleSentence(user, req.params.id, req.body?.sentence),
    'Could not add that rule.'
  )
);
app.delete(
  '/open-to/topics/:id',
  customTopicRoute((user, req) => deleteTopic(user, req.params.id), 'Could not remove topic.')
);
app.get(
  '/open-to/card/:userId',
  customTopicRoute(async (user, req) => {
    const target = String(req.params.userId || '');
    if (target !== user.id) {
      const { rows } = await query(`SELECT 1 FROM note_threads WHERE pair_key = $1 LIMIT 1`, [
        [user.id, target].sort().join('|'),
      ]);
      if (!rows.length) return { ok: false, status: 404, error: 'Not found' };
    }
    return { ok: true, topics: await publicCard(target) };
  }, 'Could not load card.')
);
app.get(
  '/open-to/held',
  customTopicRoute(async (user) => {
    const held = await listHeld(user.id);
    return { ok: true, held, count: held.length };
  }, 'Could not load held notes.')
);
app.get(
  '/open-to/held/count',
  customTopicRoute(async (user) => ({ ok: true, count: await heldCount(user.id) }), 'Could not load held notes.')
);
app.post(
  '/open-to/held/:id/decide',
  customTopicRoute(
    (user, req) => decideHeld(user.id, req.params.id, req.body?.decision, deliverAllowedGateReport),
    'Could not update that note.'
  )
);

/** Founder: gate-report queue (mistakes + agent opinion). */
app.get('/founder/gate-reports', async (req, res) => {
  try {
    const founder = await requireFounder(req, res);
    if (!founder) return;
    const status = String(req.query.status || 'open');
    const reports = await listGateReports({
      status: status === 'all' ? undefined : status,
    });
    res.json({ ok: true, reports });
  } catch (err) {
    console.error(err);
    res.status(500).json({ ok: false, error: 'Gate reports failed.' });
  }
});

app.post('/founder/gate-reports/:id/review', async (req, res) => {
  try {
    const founder = await requireFounder(req, res);
    if (!founder) return;
    const result = await agentReviewGateReport(req.params.id);
    if (!result.ok) return res.status(404).json({ ok: false, error: result.error });
    res.json({ ok: true, ...result });
  } catch (err) {
    console.error(err);
    res.status(500).json({ ok: false, error: 'Agent review failed.' });
  }
});

app.post('/founder/gate-reports/:id/decide', async (req, res) => {
  try {
    const founder = await requireFounder(req, res);
    if (!founder) return;
    const result = await decideGateReport(req.params.id, {
      decision: req.body.decision,
      note: req.body.note,
    });
    if (!result.ok) {
      return res.status(400).json({
        ok: false,
        error: result.error,
        report: result.report,
      });
    }
    res.json({
      ok: true,
      report: result.report,
      delivered: !!result.delivered,
      detail: result.detail || '',
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ ok: false, error: 'Decision failed.' });
  }
});

/** Member: report a product bug from Profile. */
app.post('/bugs', async (req, res) => {
  try {
    const user = await userFromAuth(req);
    if (!user) return res.status(401).json({ ok: false, error: 'Unauthorized' });
    const result = await submitBugReport(user.id, {
      title: req.body.title || '',
      body: req.body.body || '',
      screen: req.body.screen || '',
      platform: req.body.platform || '',
      appVersion: req.body.appVersion || '',
      buildId: req.body.buildId || '',
      deviceMeta: req.body.deviceMeta || {},
    });
    if (!result.ok) return res.status(400).json({ ok: false, error: result.error });
    res.json({ ok: true, id: result.id });
  } catch (err) {
    console.error(err);
    res.status(500).json({ ok: false, error: 'Could not file bug report.' });
  }
});

app.get('/founder/bug-reports', async (req, res) => {
  try {
    const founder = await requireFounder(req, res);
    if (!founder) return;
    const status = String(req.query.status || 'open');
    const reports = await listBugReports({
      status: status === 'all' ? undefined : status,
    });
    res.json({ ok: true, reports });
  } catch (err) {
    console.error(err);
    res.status(500).json({ ok: false, error: 'Bug reports failed.' });
  }
});

app.post('/founder/bug-reports/:id/review', async (req, res) => {
  try {
    const founder = await requireFounder(req, res);
    if (!founder) return;
    const result = await agentInvestigateBug(req.params.id);
    if (!result.ok) return res.status(404).json({ ok: false, error: result.error });
    res.json({ ok: true, ...result });
  } catch (err) {
    console.error(err);
    res.status(500).json({ ok: false, error: 'Investigate failed.' });
  }
});

app.post('/founder/bug-reports/:id/fix', async (req, res) => {
  try {
    const founder = await requireFounder(req, res);
    if (!founder) return;
    const result = await queueBugFix(req.params.id, { note: req.body.note });
    if (!result.ok) return res.status(400).json({ ok: false, error: result.error });
    res.json({
      ok: true,
      report: result.report,
      hint: 'Queued. Ship the suggested fix, then Manual Deploy API and/or eas update — then Mark fixed.',
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ ok: false, error: 'Queue fix failed.' });
  }
});

app.post('/founder/bug-reports/:id/decide', async (req, res) => {
  try {
    const founder = await requireFounder(req, res);
    if (!founder) return;
    const result = await decideBugReport(req.params.id, {
      decision: req.body.decision,
      note: req.body.note,
    });
    if (!result.ok) return res.status(400).json({ ok: false, error: result.error });
    res.json({ ok: true, report: result.report });
  } catch (err) {
    console.error(err);
    res.status(500).json({ ok: false, error: 'Decision failed.' });
  }
});

app.post('/notes/:id/close', async (req, res) => {
  try {
    const user = await userFromAuth(req);
    if (!user) return res.status(401).json({ ok: false, error: 'Unauthorized' });
    const result = await closeThread(user.id, req.params.id);
    if (!result.ok) return res.status(404).json({ ok: false, error: result.error });
    res.json({ ok: true, destroyed: !!result.destroyed, thread: result.thread || null });
  } catch (err) {
    console.error(err);
    res.status(500).json({ ok: false, error: 'Could not close chat.' });
  }
});

/**
 * Record an invite. Invites land in Known only — never create a Circle edge.
 * Reward is a non-cash reconnection perk when the invitee becomes active.
 */
app.post('/invites', async (req, res) => {
  try {
    const user = await userFromAuth(req);
    if (!user) return res.status(401).json({ ok: false, error: 'Unauthorized' });
    const inviteeId = String(req.body.inviteeId || '').trim();
    const inviteeName = String(req.body.inviteeName || '').trim();
    if (!inviteeId) return res.status(400).json({ ok: false, error: 'inviteeId required' });
    const id = newId('inv');
    await query(
      `INSERT INTO invite_rewards (id, inviter_id, invitee_id, invitee_name, status, amount_cents)
       VALUES ($1,$2,$3,$4,'pending',0)
       ON CONFLICT DO NOTHING`,
      [id, user.id, inviteeId, inviteeName]
    ).catch(async () => {
      /* table may not exist yet — best-effort */
    });
    // Known placeholder only — no connections row (Circle edge) until mutual proof.
    const joinUrl = String(req.body.joinUrl || '').trim() || publicJoinUrl(inviteeId);
    res.json({
      ok: true,
      id,
      layer: 'known',
      createsCircleEdge: false,
      reward: 'reconnect_perk',
      perk: 'extra_intro_asks',
      joinUrl,
      deepLink: `mycircle://join/${encodeURIComponent(inviteeId)}`,
      note: 'Invite lands in Known. Circle requires mutual proof. Perk unlocks when invitee is active.',
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ ok: false, error: 'Invite record failed.' });
  }
});

app.post('/invites/:inviteeId/activate', async (req, res) => {
  try {
    const user = await userFromAuth(req);
    if (!user) return res.status(401).json({ ok: false, error: 'Unauthorized' });
    // Active = verified phone + profile + reconnect/intro (caller enforces).
    // Still does NOT create a Circle edge — only unlocks the reconnection perk.
    const inviteeId = String(req.params.inviteeId || '').trim();
    await query(
      `UPDATE invite_rewards SET status = 'rewarded', unlocked_at = NOW()
       WHERE invitee_id = $1 AND status = 'pending'`,
      [inviteeId]
    ).catch(() => {});
    res.json({
      ok: true,
      createsCircleEdge: false,
      perk: {
        type: 'reconnect_perk',
        choices: ['circle_pro_month', 'extra_intro_asks'],
        note: 'Non-cash reconnection perk — no cash or gift cards.',
      },
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ ok: false, error: 'Activate failed.' });
  }
});

boot().catch((err) => {
  console.error(err);
  process.exit(1);
});
